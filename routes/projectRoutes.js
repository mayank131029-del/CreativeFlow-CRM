const express = require('express')
const getPagination = require("../utils/pagination");
const getSorting = require("../utils/sorting");
const getClientQuery = require("../utils/clientQuery");
const { sendEmail } = require("../utils/email");

const { ObjectId } = require("mongodb");

const allowedStatuses = [
    "planning",
    "active",
    "review",
    "completed",
    "on_hold",
    "cancelled"
];



function createprojectroute(checkAuth, checkrole, client, users, projects, logAudit = () => {}) {

    const router = express.Router()


    router.get(
        "/:id/team",
        checkAuth,
        checkrole("admin", "manager"),
        async (req, res) => {
            try {
                const { id } = req.params;

                if (!ObjectId.isValid(id)) {
                    return res.status(400).json({
                        message: "Invalid project ID"
                    });
                }

                const project = await projects.findOne({
                    _id: new ObjectId(id)
                });

                if (!project) {
                    return res.status(404).json({
                        message: "Project not found"
                    });
                }

                const teamIds = project.assignedUsers || [];

                const teamMembers = await users.find(
                    {
                        _id: {
                            $in: teamIds.map(
                                userId => new ObjectId(userId.toString())
                            )
                        },
                        role: "team_member"
                    },
                    {
                        projection: {
                            password: 0
                        }
                    }
                ).toArray();

                res.json(teamMembers);
            } catch (error) {
                console.error(error);

                res.status(500).json({
                    message: "Unable to load project team"
                });
            }
        }
    );

    // GET single project details (enriched with client and assigned team names)
    router.get("/:id", checkAuth, async (req, res) => {
        try {
            const { id } = req.params;

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({ message: "Invalid project ID" });
            }

            const user = await users.findOne(
                { _id: new ObjectId(req.user.userId) },
                { projection: { password: 0 } }
            );

            if (!user) {
                return res.status(404).json({ message: "User not found" });
            }

            const project = await projects.findOne({ _id: new ObjectId(id) });

            if (!project) {
                return res.status(404).json({ message: "Project not found" });
            }

            if (user.role === "team_member") {
                const isAssigned = (project.assignedUsers || []).some(
                    uid => uid.equals(user._id)
                );
                if (!isAssigned) {
                    return res.status(403).json({ message: "You do not have access to this project" });
                }
            } else if (user.role === "client") {
                if (!user.clientId || !project.clientId || !project.clientId.equals(user.clientId)) {
                    return res.status(403).json({ message: "You do not have access to this project" });
                }
            } else if (user.role !== "admin" && user.role !== "manager") {
                return res.status(403).json({ message: "Unauthorized" });
            }

            const clientDetails = project.clientId
                ? await client.findOne({ _id: project.clientId })
                : null;

            const teamIds = project.assignedUsers || [];
            const assignedUserDetails = teamIds.length
                ? await users
                    .find(
                        { _id: { $in: teamIds } },
                        { projection: { name: 1, designation: 1, role: 1 } }
                    )
                    .toArray()
                : [];

            return res.json({
                ...project,
                clientName: clientDetails?.name || "Unknown client",
                clientCompany: clientDetails?.company || "Unknown company",
                assignedUserDetails
            });
        } catch (error) {
            console.error("GET /projects/:id error:", error);
            return res.status(500).json({ message: "Failed to load project details" });
        }
    });

    router.get("/", checkAuth, async (req, res) => {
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

            if (user.role === "admin" || user.role === "manager") {

                data = await projects.find({}).toArray();

            } else if (user.role === "team_member") {

                data = await projects.find({
                    assignedUsers: new ObjectId(req.user.userId)
                }).toArray();

            }

            else if (user.role === "client") {

                data = await projects.find({
                    clientId: user.clientId
                }).toArray();

            }

            else {
                return res.status(403).json({
                    message: "Unauthorized"
                });
            }


            const clientIds = [
                ...new Map(
                    data
                        .filter(project => project.clientId)
                        .map(project => [
                            String(project.clientId),
                            project.clientId
                        ])
                ).values()
            ];

            const clientDocuments = clientIds.length
                ? await client.find({
                    _id: {
                        $in: clientIds
                    }
                }).toArray()
                : [];

            const clientMap = new Map(
                clientDocuments.map(item => [
                    String(item._id),
                    item
                ])
            );

            const enrichedProjects = data.map(project => {
                const clientDetails = clientMap.get(
                    String(project.clientId)
                );

                return {
                    ...project,
                    clientName: clientDetails?.name || "Unknown client",
                    clientCompany: clientDetails?.company || "Unknown company"
                };
            });

            res.json(enrichedProjects);


        } catch (error) {
            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });
        }
    });



    router.patch("/:id", checkAuth, checkrole("admin", "manager"), async (req, res) => {

        try {

            if (!ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid Project Id"
                })
            }

            const projectId = new ObjectId(req.params.id)

            const {
                name,
                clientId,
                description,
                status,
                startDate,
                deadline
            } = req.body;

            const updateData = {}

            if (name !== undefined) {
                updateData.name = name;
            }

            if (description !== undefined) {
                updateData.description = description;
            }

            if (startDate !== undefined) {
                updateData.startDate = startDate ? new Date(startDate) : null;
            }

            if (deadline !== undefined) {
                updateData.deadline = deadline ? new Date(deadline) : null;
            }

            if (clientId !== undefined) {
                if (!ObjectId.isValid(clientId)) {
                    return res.status(400).json({
                        message: "Invalid Client Id"
                    })
                }

                const existclient = await client.findOne({
                    _id: new ObjectId(clientId)
                });

                if (!existclient) {
                    return res.status(404).json({
                        message: "Client Not Found"
                    })
                }

                updateData.clientId = new ObjectId(clientId)

            }

            if (status !== undefined) {
                if (!allowedStatuses.includes(status)) {
                    return res.status(400).json({
                        message: "Invalid Project Status"
                    })
                }

                updateData.status = status
            }


            if (Object.keys(updateData).length === 0) {
                return res.status(400).json({
                    message: "No fields provided for update"
                });
            }

            const result = await projects.findOneAndUpdate(
                { _id: projectId },
                {
                    $set: updateData

                },
                {
                    returnDocument: "after"
                }
            )

            if (!result) {
                return res.status(404).json({
                    message: "Project not Found"
                })
            }


            res.json({
                message: "Project Updated  Successfully",
                project: result
            })

        } catch (error) {
            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });
        }

    })



    router.delete("/:id", checkAuth, checkrole("admin"), async (req, res) => {
        try {

            if (!ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid  Project Id"
                })
            }

            const projectId = new ObjectId(req.params.id)

            const result = await projects.deleteOne({
                _id: projectId
            })
            if (result.deletedCount === 0) {
                return res.status(404).json({
                    message: "Project not found"
                })
            }

            logAudit(req, {
                action: "project.deleted",
                entityType: "project",
                entityId: projectId,
                summary: `Deleted project ${projectId}`
            });

            res.json({
                message: "Project  Deleted Successfully"
            })
        } catch (error) {
            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });
        }
    }
    );

    router.post(
        "/", checkAuth, checkrole("admin", "manager"), async (req, res) => {
            try {
                const {
                    name,
                    clientId,
                    description,
                    status,
                    startDate,
                    deadline
                } = req.body;

                if (!name || !clientId || !status) {
                    return res.status(400).json({
                        message: "Name, clientId and status are required"
                    });
                }

                if (!ObjectId.isValid(clientId)) {
                    return res.status(400).json({
                        message: "Invalid client ID"
                    });
                }

                const clientobjectId = new ObjectId(clientId)

                const existingClient = await client.findOne({
                    _id: clientobjectId
                })
                if (!existingClient) {
                    return res.status(404).json({
                        message: "Client not found"
                    });
                }



                if (!allowedStatuses.includes(status)) {
                    return res.status(400).json({
                        message: "Invalid project status"
                    });
                }


                const newProject = {
                    name,
                    clientId: clientobjectId,
                    description: description || "",
                    status,
                    startDate: startDate ? new Date(startDate) : null,
                    deadline: deadline ? new Date(deadline) : null,
                    assignedUsers: [],
                    createdAt: new Date()
                };

                const result = await projects.insertOne(newProject)
                newProject._id = result.insertedId;

                res.status(201).json({
                    message: "Project Created",
                    project: newProject
                })

            } catch (error) {
                console.log(error);
                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );


    router.patch(
        "/:id/assign",
        checkAuth,
        checkrole("admin", "manager"),
        async (req, res) => {
            try {

                // 1. Validate project ID
                if (!ObjectId.isValid(req.params.id)) {
                    return res.status(400).json({
                        message: "Invalid project ID"
                    });
                }

                const projectId = new ObjectId(req.params.id);


                // 2. Validate assignedUsers is an array
                if (!Array.isArray(req.body.assignedUsers)) {
                    return res.status(400).json({
                        message: "assignedUsers must be an array"
                    });
                }


                // 3. Validate every user ID
                const validUserIds = req.body.assignedUsers.every(
                    id => ObjectId.isValid(id)
                );

                if (!validUserIds) {
                    return res.status(400).json({
                        message: "One or more user IDs are invalid"
                    });
                }


                // 4. Deduplicate and convert user IDs to ObjectIds
                const uniqueUserIdStrings = [
                    ...new Set(req.body.assignedUsers.map(String))
                ];
                const userIds = uniqueUserIdStrings.map(
                    id => new ObjectId(id)
                );


                // 5. Check that project exists
                const existingProject = await projects.findOne({
                    _id: projectId
                });

                if (!existingProject) {
                    return res.status(404).json({
                        message: "Project not found"
                    });
                }


                // 6. Check that all users exist
                const foundUsers = await users.find({
                    _id: { $in: userIds }
                }).toArray();

                if (foundUsers.length !== userIds.length) {
                    return res.status(404).json({
                        message: "One or more users not found"
                    });
                }


                // 7. Check that all users are team members
                const allTeamMembers = foundUsers.every(
                    user => user.role === "team_member"
                );

                if (!allTeamMembers) {
                    return res.status(400).json({
                        message: "Only team members can be assigned to projects"
                    });
                }

                const previousUserIds = (existingProject.assignedUsers || [])
                    .map(id => id.toString());

                const newlyAssignedUsers = foundUsers.filter(
                    user => !previousUserIds.includes(user._id.toString())
                );

                const result = await projects.findOneAndUpdate({
                    _id: projectId
                },
                    {
                        $set: {
                            assignedUsers: userIds
                        }
                    },
                    {
                        returnDocument: "after"
                    })

                if (!result) {
                    return res.status(404).json({
                        message: "Project not found"
                    });
                }


                // Fire-and-forget notification emails so the API responds immediately
                Promise.allSettled(
                    newlyAssignedUsers
                        .filter(user => Boolean(user.email))
                        .map(user =>
                            sendEmail({
                                to: user.email,
                                subject: `New Project Assigned: ${result.name}`,
                                text: `Hello ${user.name},\n\nYou have been assigned to a new project in CreativeFlow CRM.\n\nProject: ${result.name}\nStatus: ${result.status}\nDescription: ${result.description || "No description provided"}\nDeadline: ${result.deadline ? new Date(result.deadline).toLocaleDateString("en-IN") : "Not specified"}\n\nPlease log in to CreativeFlow CRM to view the project details.\n\nCreativeFlow CRM`
                            }).catch(emailError => {
                                console.error(
                                    `Project email failed for ${user.email}:`,
                                    emailError.message
                                );
                            })
                        )
                );


                res.json({
                    message: "Users assigned successfully",
                    project: result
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

module.exports = createprojectroute