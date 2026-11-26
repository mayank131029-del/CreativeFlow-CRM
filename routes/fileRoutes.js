const express = require('express')
const { ObjectId } = require("mongodb");

function createfileroute(checkAuth, checkrole, projects, files, users) {
    const router = express.Router()

    router.post(
        "/",
        checkAuth,
        checkrole("admin", "manager", "team_member"),
        async (req, res) => {
            try {

                const {
                    name,
                    projectId,
                    url,
                    type
                } = req.body;

                // Validate required fields
                if (!name || !projectId || !url || !type) {
                    return res.status(400).json({
                        message: "Name, projectId, url and type are required"
                    });
                }

                // Validate project ID
                if (!ObjectId.isValid(projectId)) {
                    return res.status(400).json({
                        message: "Invalid project ID"
                    });
                }

                const projectObjectId = new ObjectId(projectId);

                // Check project exists
                const existingProject = await projects.findOne({
                    _id: projectObjectId
                });

                if (!existingProject) {
                    return res.status(404).json({
                        message: "Project not found"
                    });
                }

                // Current logged-in user
                const userId = new ObjectId(req.user.userId);

                // Create file document
                const newFile = {
                    name: name,
                    projectId: projectObjectId,
                    uploadedBy: userId,
                    url: url,
                    type: type,
                    createdAt: new Date()
                };

                const result = await files.insertOne(newFile);

                newFile._id = result.insertedId;

                res.status(201).json({
                    message: "File added successfully",
                    file: newFile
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

            const user = await users.findOne({
                _id: new ObjectId(req.user.userId)
            });

            if (!user) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            let data;

            // Admin and Manager can see all files
            if (user.role === "admin" || user.role === "manager") {

                data = await files.find({}).toArray();

            }

            // Team Member can see files from their assigned projects
            else if (user.role === "team_member") {

                const userProjects = await projects.find({
                    assignedUsers: user._id
                }).toArray();

                const projectIds = userProjects.map(
                    project => project._id
                );

                data = await files.find({
                    projectId: { $in: projectIds }
                }).toArray();

            }

            // Client can see files from their own projects
            else if (user.role === "client") {

                const userProjects = await projects.find({
                    clientId: user.clientId
                }).toArray();

                const projectIds = userProjects.map(
                    project => project._id
                );

                data = await files.find({
                    projectId: { $in: projectIds }
                }).toArray();

            }

            else {
                return res.status(403).json({
                    message: "Unauthorized"
                });
            }

            res.json(data);

        } catch (error) {

            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });

        }
    });



    router.get("/:id", checkAuth, async (req, res) => {
        try {

            // Validate file ID
            if (!ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid file ID"
                });
            }

            const fileId = new ObjectId(req.params.id);

            // Find file
            const file = await files.findOne({
                _id: fileId
            });

            if (!file) {
                return res.status(404).json({
                    message: "File not found"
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

            // Admin and Manager can access any file
            if (user.role === "admin" || user.role === "manager") {
                return res.json(file);
            }

            // Team Member
            if (user.role === "team_member") {

                const project = await projects.findOne({
                    _id: file.projectId,
                    assignedUsers: uidser._
                });

                if (!project) {
                    return res.status(403).json({
                        message: "You do not have access to this file"
                    });
                }

                return res.json(file);
            }

            // Client
            if (user.role === "client") {

                const project = await projects.findOne({
                    _id: file.projectId,
                    clientId: user.clientId
                });

                if (!project) {
                    return res.status(403).json({
                        message: "You do not have access to this file"
                    });
                }

                return res.json(file);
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
    });



    router.delete(
        "/:id",
        checkAuth,
        checkrole("admin"),
        async (req, res) => {
            try {

                // Validate file ID
                if (!ObjectId.isValid(req.params.id)) {
                    return res.status(400).json({
                        message: "Invalid file ID"
                    });
                }

                const fileId = new ObjectId(req.params.id);

                // Delete file
                const result = await files.deleteOne({
                    _id: fileId
                });

                // File not found
                if (result.deletedCount === 0) {
                    return res.status(404).json({
                        message: "File not found"
                    });
                }

                res.json({
                    message: "File deleted successfully"
                });

            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });

            }
        }
    );



    router.patch(
        "/:id",
        checkAuth,
        async (req, res) => {
            try {

                // Validate file ID
                if (!ObjectId.isValid(req.params.id)) {
                    return res.status(400).json({
                        message: "Invalid file ID"
                    });
                }

                const fileId = new ObjectId(req.params.id);

                // Find existing file
                const existingFile = await files.findOne({
                    _id: fileId
                });

                if (!existingFile) {
                    return res.status(404).json({
                        message: "File not found"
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

                // Client cannot update files
                if (user.role === "client") {
                    return res.status(403).json({
                        message: "Clients cannot update files"
                    });
                }

                // Team Member can update only files
                // belonging to their assigned project
                if (user.role === "team_member") {

                    const project = await projects.findOne({
                        _id: existingFile.projectId,
                        assignedUsers: user._id
                    });

                    if (!project) {
                        return res.status(403).json({
                            message: "You do not have access to this file"
                        });
                    }
                }

                const {
                    name,
                    url,
                    type
                } = req.body;

                const updateData = {};

                // Update name
                if (name !== undefined) {
                    updateData.name = name;
                }

                // Update URL
                if (url !== undefined) {
                    updateData.url = url;
                }

                // Update type
                if (type !== undefined) {
                    updateData.type = type;
                }

                // Nothing to update
                if (Object.keys(updateData).length === 0) {
                    return res.status(400).json({
                        message: "No fields provided for update"
                    });
                }

                // Update file
                const result = await files.findOneAndUpdate(
                    { _id: fileId },
                    {
                        $set: updateData
                    },
                    {
                        returnDocument: "after"
                    }
                );

                if (!result) {
                    return res.status(404).json({
                        message: "File not found"
                    });
                }

                res.json({
                    message: "File updated successfully",
                    file: result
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

module.exports = createfileroute