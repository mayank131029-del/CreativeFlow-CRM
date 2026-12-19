const express = require("express");
const { ObjectId } = require("mongodb");

const allowedRevisionStatuses = [
    "pending",
    "in_progress",
    "completed"
];

function createrevisionroute(checkrole, users, projects, checkAuth, approvals, revisions) {
    const router = express.Router()

    router.post(
        "/",
        checkAuth,
        checkrole("admin", "manager", "team_member"),
        async (req, res) => {

            try {

                const { approvalId, description } = req.body;

                // Check required fields
                if (!approvalId || !description) {
                    return res.status(400).json({
                        message: "approvalId and description are required"
                    });
                }

                // Validate approvalId
                if (!ObjectId.isValid(approvalId)) {
                    return res.status(400).json({
                        message: "Invalid approvalId"
                    });
                }

                const approvalObjectId = new ObjectId(approvalId);

                // Find approval
                const approval = await approvals.findOne({
                    _id: approvalObjectId
                });

                if (!approval) {
                    return res.status(404).json({
                        message: "Approval not found"
                    });
                }

                // Revision should only be created
                // when client requested changes
                if (approval.status !== "changes_requested") {
                    return res.status(400).json({
                        message: "Revision can only be created when approval status is changes_requested"
                    });
                }

                // Get current user
                const user = await users.findOne({
                    _id: new ObjectId(req.user.userId)
                });

                if (!user) {
                    return res.status(404).json({
                        message: "User not found"
                    });
                }

                // Team member must belong to project
                if (user.role === "team_member") {

                    const project = await projects.findOne({
                        _id: approval.projectId,
                        assignedUsers: user._id
                    });

                    if (!project) {
                        return res.status(403).json({
                            message: "You are not assigned to this project"
                        });
                    }
                }

                // Prevent duplicate pending/in-progress revision
                const existingRevision = await revisions.findOne({
                    approvalId: approval._id,
                    status: {
                        $in: ["pending", "in_progress"]
                    }
                });

                if (existingRevision) {
                    return res.status(409).json({
                        message: "An active revision already exists for this approval"
                    });
                }

                const newRevision = {
                    approvalId: approval._id,
                    projectId: approval.projectId,
                    fileId: approval.fileId,
                    requestedBy: user._id,
                    description: description.trim(),
                    status: "pending",
                    createdAt: new Date(),
                    completedAt: null
                };

                const result = await revisions.insertOne(newRevision);

                const data = await revisions.findOne({
                    _id: result.insertedId
                });

                res.status(201).json({
                    message: "Revision created successfully",
                    revision: data
                });

            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );


    // GET ALL REVISIONS
    router.get(
        "/",
        checkAuth,
        async (req, res) => {

            try {

                const user = await users.findOne({
                    _id: new ObjectId(req.user.userId)
                });

                if (!user) {
                    return res.status(404).json({
                        message: "User not found"
                    });
                }

                let data;

                // Admin / Manager → all revisions
                if (user.role === "admin" || user.role === "manager") {

                    data = await revisions
                        .find({})
                        .sort({ createdAt: -1 })
                        .toArray();

                }

                // Team Member → only assigned project revisions
                else if (user.role === "team_member") {

                    const userProjects = await projects.find({
                        assignedUsers: user._id
                    }).toArray();

                    const projectIds = userProjects.map(
                        project => project._id
                    );

                    data = await revisions
                        .find({
                            projectId: {
                                $in: projectIds
                            }
                        })
                        .sort({ createdAt: -1 })
                        .toArray();

                }

                // Client → their own projects
                else if (user.role === "client") {

                    const userProjects = await projects.find({
                        clientId: user.clientId
                    }).toArray();

                    const projectIds = userProjects.map(
                        project => project._id
                    );

                    data = await revisions
                        .find({
                            projectId: {
                                $in: projectIds
                            }
                        })
                        .sort({ createdAt: -1 })
                        .toArray();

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
                    data = data.filter(r => String(r.projectId) === req.query.projectId);
                }

                const requesterIds = [
                    ...new Map(
                        data.filter(r => r.requestedBy).map(r => [String(r.requestedBy), r.requestedBy])
                    ).values()
                ];
                const requesters = requesterIds.length
                    ? await users.find({ _id: { $in: requesterIds } }, { projection: { name: 1, role: 1 } }).toArray()
                    : [];
                const requesterMap = new Map(requesters.map(u => [String(u._id), u.name]));

                const enriched = data.map(r => ({
                    ...r,
                    requestedByName: requesterMap.get(String(r.requestedBy)) || "Unknown"
                }));

                res.status(200).json({
                    revisions: enriched
                });

            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );


    // GET SINGLE REVISION
    router.get(
        "/:id",
        checkAuth,
        async (req, res) => {

            try {

                const { id } = req.params;

                if (!ObjectId.isValid(id)) {
                    return res.status(400).json({
                        message: "Invalid revision ID"
                    });
                }

                const revision = await revisions.findOne({
                    _id: new ObjectId(id)
                });

                if (!revision) {
                    return res.status(404).json({
                        message: "Revision not found"
                    });
                }

                const user = await users.findOne({
                    _id: new ObjectId(req.user.userId)
                });

                if (!user) {
                    return res.status(404).json({
                        message: "User not found"
                    });
                }

                // Admin / Manager → any revision
                if (
                    user.role === "admin" ||
                    user.role === "manager"
                ) {
                    return res.status(200).json({
                        revision
                    });
                }

                // Team Member → assigned project only
                if (user.role === "team_member") {

                    const project = await projects.findOne({
                        _id: revision.projectId,
                        assignedUsers: user._id
                    });

                    if (!project) {
                        return res.status(403).json({
                            message: "You do not have access to this revision"
                        });
                    }

                    return res.status(200).json({
                        revision
                    });
                }

                // Client → own project only
                if (user.role === "client") {

                    const project = await projects.findOne({
                        _id: revision.projectId,
                        clientId: user.clientId
                    });

                    if (!project) {
                        return res.status(403).json({
                            message: "You do not have access to this revision"
                        });
                    }

                    return res.status(200).json({
                        revision
                    });
                }

                return res.status(403).json({
                    message: "Unauthorized"
                });

            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );


    // UPDATE REVISION
    router.patch(
        "/:id",
        checkAuth,
        async (req, res) => {

            try {

                const { id } = req.params;

                if (!ObjectId.isValid(id)) {
                    return res.status(400).json({
                        message: "Invalid revision ID"
                    });
                }

                const revision = await revisions.findOne({
                    _id: new ObjectId(id)
                });

                if (!revision) {
                    return res.status(404).json({
                        message: "Revision not found"
                    });
                }

                const user = await users.findOne({
                    _id: new ObjectId(req.user.userId)
                });

                if (!user) {
                    return res.status(404).json({
                        message: "User not found"
                    });
                }

                // Check permission
                if (
                    user.role !== "admin" &&
                    user.role !== "manager"
                ) {

                    if (user.role !== "team_member") {
                        return res.status(403).json({
                            message: "Unauthorized"
                        });
                    }

                    const project = await projects.findOne({
                        _id: revision.projectId,
                        assignedUsers: user._id
                    });

                    if (!project) {
                        return res.status(403).json({
                            message: "You are not assigned to this project"
                        });
                    }
                }

                const { description, status } = req.body;

                const updateData = {};

                // Update description
                if (description !== undefined) {

                    if (
                        typeof description !== "string" ||
                        !description.trim()
                    ) {
                        return res.status(400).json({
                            message: "Description cannot be empty"
                        });
                    }

                    updateData.description = description.trim();
                }

                // Update status
                if (status !== undefined) {

                    if (!allowedRevisionStatuses.includes(status)) {
                        return res.status(400).json({
                            message: "Invalid revision status"
                        });
                    }

                    updateData.status = status;

                    // Automatically set completedAt
                    if (status === "completed") {
                        updateData.completedAt = new Date();
                    }

                    // Remove completedAt if revision is moved
                    // back from completed
                    if (status !== "completed") {
                        updateData.completedAt = null;
                    }
                }

                // Nothing to update
                if (Object.keys(updateData).length === 0) {
                    return res.status(400).json({
                        message: "No valid fields provided for update"
                    });
                }

                const result = await revisions.findOneAndUpdate(
                    {
                        _id: new ObjectId(id)
                    },
                    {
                        $set: updateData
                    },
                    {
                        returnDocument: "after"
                    }
                );

                res.status(200).json({
                    message: "Revision updated successfully",
                    revision: result
                });

            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );


    // DELETE REVISION
    router.delete(
        "/:id",
        checkAuth,
        checkrole("admin"),
        async (req, res) => {

            try {

                const { id } = req.params;

                if (!ObjectId.isValid(id)) {
                    return res.status(400).json({
                        message: "Invalid revision ID"
                    });
                }

                const result = await revisions.deleteOne({
                    _id: new ObjectId(id)
                });

                if (result.deletedCount === 0) {
                    return res.status(404).json({
                        message: "Revision not found"
                    });
                }

                res.status(200).json({
                    message: "Revision deleted successfully"
                });

            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );


    return router
}

module.exports = createrevisionroute