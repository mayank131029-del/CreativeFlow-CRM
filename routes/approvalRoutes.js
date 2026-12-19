const express = require('express')
const { ObjectId } = require('mongodb')


function createapprovalroute(checkAuth, projects, checkrole, files, users, approvals, revisions, notifications) {

    const router = express.Router()

    router.post(
        "/",
        checkAuth,
        checkrole("admin", "manager", "team_member"),
        async (req, res) => {
            try {

                const {
                    projectId,
                    fileId,
                    message
                } = req.body;

                if (!projectId || !fileId) {
                    return res.status(400).json({
                        message: "projectId and fileId are required"
                    });
                }

                // Validate project ID
                if (!ObjectId.isValid(projectId)) {
                    return res.status(400).json({
                        message: "Invalid project ID"
                    });
                }

                // Validate file ID
                if (!ObjectId.isValid(fileId)) {
                    return res.status(400).json({
                        message: "Invalid file ID"
                    });
                }

                const projectObjectId = new ObjectId(projectId);
                const fileObjectId = new ObjectId(fileId);

                // Check project
                const project = await projects.findOne({
                    _id: projectObjectId
                });

                if (!project) {
                    return res.status(404).json({
                        message: "Project not found"
                    });
                }

                // Check file
                const file = await files.findOne({
                    _id: fileObjectId
                });

                if (!file) {
                    return res.status(404).json({
                        message: "File not found"
                    });
                }

                // Make sure file belongs to this project
                if (!file.projectId.equals(projectObjectId)) {
                    return res.status(400).json({
                        message: "File does not belong to this project"
                    });
                }

                // Get logged-in user
                const user = await users.findOne({
                    _id: new ObjectId(req.user.userId)
                });

                if (!user) {
                    return res.status(404).json({
                        message: "User not found"
                    });
                }

                // Team Member must belong to the project
                if (user.role === "team_member") {

                    const isAssigned = (project.assignedUsers || []).some(
                        id => id.equals(user._id)
                    );

                    if (!isAssigned) {
                        return res.status(403).json({
                            message: "You do not have access to this project"
                        });
                    }
                }

                const newApproval = {
                    projectId: projectObjectId,
                    fileId: fileObjectId,
                    requestedBy: user._id,
                    reviewedBy: null,
                    status: "pending",
                    message: message || "",
                    reviewComment: "",
                    createdAt: new Date(),
                    reviewedAt: null
                };

                const result = await approvals.insertOne(newApproval);

                newApproval._id = result.insertedId;

                res.status(201).json({
                    message: "Approval request created successfully",
                    approval: newApproval
                });

            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );


    router.get("/", checkAuth, async (req, res) => {
        try {

            // Find logged-in user
            const user = await users.findOne({
                _id: new ObjectId(req.user.userId)
            });

            if (!user) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            let data;

            // Admin and Manager
            if (user.role === "admin" || user.role === "manager") {

                data = await approvals.find({}).toArray();

            }

            // Team Member
            else if (user.role === "team_member") {

                const userProjects = await projects.find({
                    assignedUsers: user._id
                }).toArray();

                const projectIds = userProjects.map(
                    project => project._id
                );

                data = await approvals.find({
                    projectId: { $in: projectIds }
                }).toArray();

            }

            // Client
            else if (user.role === "client") {

                const userProjects = await projects.find({
                    clientId: user.clientId
                }).toArray();

                const projectIds = userProjects.map(
                    project => project._id
                );

                data = await approvals.find({
                    projectId: { $in: projectIds }
                }).toArray();

            }

            else {
                return res.status(403).json({
                    message: "Unauthorized"
                });
            }

            // Optional projectId filter
            if (req.query.projectId) {
                if (!ObjectId.isValid(req.query.projectId)) {
                    return res.status(400).json({ message: "Invalid projectId" });
                }
                data = data.filter(a => String(a.projectId) === req.query.projectId);
            }

            // Enrich file and user names
            const userIds = [
                ...new Map(
                    data
                        .flatMap(a => [a.requestedBy, a.reviewedBy])
                        .filter(Boolean)
                        .map(id => [String(id), id])
                ).values()
            ];
            const fileIds = [
                ...new Map(
                    data.map(a => a.fileId).filter(Boolean).map(id => [String(id), id])
                ).values()
            ];

            const [userDocs, fileDocs] = await Promise.all([
                userIds.length ? users.find({ _id: { $in: userIds } }, { projection: { name: 1 } }).toArray() : [],
                fileIds.length ? files.find({ _id: { $in: fileIds } }, { projection: { name: 1, url: 1, type: 1 } }).toArray() : []
            ]);

            const userMap = new Map(userDocs.map(u => [String(u._id), u.name]));
            const fileMap = new Map(fileDocs.map(f => [String(f._id), f]));

            const enriched = data
                .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                .map(a => ({
                    ...a,
                    requestedByName: userMap.get(String(a.requestedBy)) || "Unknown",
                    reviewedByName: a.reviewedBy ? (userMap.get(String(a.reviewedBy)) || "Unknown") : null,
                    fileName: fileMap.get(String(a.fileId))?.name || "Deleted file",
                    fileUrl: fileMap.get(String(a.fileId))?.url || null
                }));

            res.json(enriched);

        } catch (error) {

            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });

        }
    });



    router.patch(
        "/:id/review",
        checkAuth,
        async (req, res) => {

            try {

                const { id } = req.params;
                const { status, reviewComment } = req.body;

                // Validate approval ID
                if (!ObjectId.isValid(id)) {
                    return res.status(400).json({
                        message: "Invalid approval ID"
                    });
                }

                // Validate status
                if (
                    status !== "approved" &&
                    status !== "changes_requested"
                ) {
                    return res.status(400).json({
                        message: "Invalid review status"
                    });
                }

                // Find current user
                const user = await users.findOne({
                    _id: new ObjectId(req.user.userId)
                });

                if (!user) {
                    return res.status(404).json({
                        message: "User not found"
                    });
                }

                // Only client can review
                if (user.role !== "client") {
                    return res.status(403).json({
                        message: "Only clients can review approvals"
                    });
                }

                // Find approval
                const approval = await approvals.findOne({
                    _id: new ObjectId(id)
                });

                if (!approval) {
                    return res.status(404).json({
                        message: "Approval not found"
                    });
                }

                // Make sure approval belongs to client's project
                const project = await projects.findOne({
                    _id: approval.projectId,
                    clientId: user.clientId
                });

                if (!project) {
                    return res.status(403).json({
                        message: "You do not have access to this approval"
                    });
                }

                // Prevent reviewing an already completed approval
                if (
                    approval.status === "approved" ||
                    approval.status === "changes_requested"
                ) {
                    return res.status(400).json({
                        message: "This approval has already been reviewed"
                    });
                }


                // =========================
                // UPDATE APPROVAL
                // =========================

                const updatedApproval = await approvals.findOneAndUpdate(
                    {
                        _id: approval._id
                    },
                    {
                        $set: {
                            status,
                            reviewedBy: user._id,
                            reviewComment: reviewComment || "",
                            reviewedAt: new Date()
                        }
                    },
                    {
                        returnDocument: "after"
                    }
                );


                // =========================
                // IF APPROVED
                // =========================

                if (status === "approved") {

                    return res.status(200).json({
                        message: "Approval approved successfully",
                        approval: updatedApproval
                    });
                }


                // =========================
                // CHANGES REQUESTED
                // =========================

                // Create revision
                const newRevision = {
                    approvalId: approval._id,
                    projectId: approval.projectId,
                    fileId: approval.fileId,
                    requestedBy: user._id,
                    description: reviewComment || "Changes requested by client",
                    status: "pending",
                    createdAt: new Date(),
                    completedAt: null
                };

                const revisionResult = await revisions.insertOne(
                    newRevision
                );

                const revision = await revisions.findOne({
                    _id: revisionResult.insertedId
                });


                // =========================
                // FIND TEAM MEMBERS
                // =========================

                const teamMembers = await users.find({
                    _id: {
                        $in: project.assignedUsers || []
                    },
                    role: "team_member"
                }).toArray();


                // =========================
                // CREATE NOTIFICATIONS
                // =========================

                if (teamMembers.length > 0) {

                    const notificationData = teamMembers.map(
                        member => ({
                            recipientId: member._id,
                            type: "revision",
                            message: `Client requested changes on ${project.name}`,
                            projectId: project._id,
                            relatedId: revision._id,
                            isRead: false,
                            createdAt: new Date()
                        })
                    );

                    await notifications.insertMany(
                        notificationData
                    );
                }


                // =========================
                // RESPONSE
                // =========================

                res.status(200).json({
                    message: "Changes requested and revision created",
                    approval: updatedApproval,
                    revision
                });


            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );



    router.get("/:id", checkAuth, async (req, res) => {
        try {

            // Validate approval ID
            if (!ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid approval ID"
                });
            }

            const approvalId = new ObjectId(req.params.id);

            // Find approval
            const approval = await approvals.findOne({
                _id: approvalId
            });

            if (!approval) {
                return res.status(404).json({
                    message: "Approval request not found"
                });
            }

            // Find logged-in user
            const user = await users.findOne({
                _id: new ObjectId(req.user.userId)
            });

            if (!user) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            // Admin and Manager can view any approval
            if (user.role === "admin" || user.role === "manager") {
                return res.json(approval);
            }

            // Team Member
            if (user.role === "team_member") {

                const project = await projects.findOne({
                    _id: approval.projectId,
                    assignedUsers: user._id
                });

                if (!project) {
                    return res.status(403).json({
                        message: "You do not have access to this approval"
                    });
                }

                return res.json(approval);
            }

            // Client
            if (user.role === "client") {

                const project = await projects.findOne({
                    _id: approval.projectId,
                    clientId: user.clientId
                });

                if (!project) {
                    return res.status(403).json({
                        message: "You do not have access to this approval"
                    });
                }

                return res.json(approval);
            }

            // Unknown role
            return res.status(403).json({
                message: "Unauthorized"
            });

        } catch (error) {

            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });

        }
    });
    return router
}


module.exports = createapprovalroute