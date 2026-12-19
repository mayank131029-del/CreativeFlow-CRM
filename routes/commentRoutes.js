const express = require('express')
const { ObjectId } = require("mongodb")

function createcommentroute(checkAuth, checkrole, users, projects, comments ) {
    const router = express.Router()

    router.post("/", checkAuth, async (req, res) => {
        try {

            const {
                projectId,
                message
            } = req.body;

            // Validate required fields
            if (
                typeof projectId !== "string" || !projectId.trim() ||
                typeof message !== "string" || !message.trim()
            ) {
                return res.status(400).json({
                    message: "projectId and message are required"
                });
            }

            // Validate project ID
            if (!ObjectId.isValid(projectId)) {
                return res.status(400).json({
                    message: "Invalid project ID"
                });
            }

            const projectObjectId = new ObjectId(projectId);

            // Find project
            const project = await projects.findOne({
                _id: projectObjectId
            });

            if (!project) {
                return res.status(404).json({
                    message: "Project not found"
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

            // Check whether user has access to this project
            if (user.role === "admin" || user.role === "manager") {

                // Allowed

            } else if (user.role === "team_member") {

                const isAssigned = (project.assignedUsers || []).some(
                    id => id.equals(user._id)
                );

                if (!isAssigned) {
                    return res.status(403).json({
                        message: "You do not have access to this project"
                    });
                }

            } else if (user.role === "client") {

                if (!user.clientId || !project.clientId || !project.clientId.equals(user.clientId)) {
                    return res.status(403).json({
                        message: "You do not have access to this project"
                    });
                }

            } else {

                return res.status(403).json({
                    message: "Unauthorized"
                });

            }

            // Create comment
            const newComment = {
                projectId: projectObjectId,
                userId: user._id,
                message: message.trim(),
                createdAt: new Date()
            };

            const result = await comments.insertOne(newComment);

            newComment._id = result.insertedId;

            res.status(201).json({
                message: "Comment added successfully",
                comment: newComment
            });

        } catch (error) {

            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });

        }
    });



    router.get("/", checkAuth, async (req, res) => {
        try {

            const { projectId } = req.query;

            // Validate projectId
            if (!projectId) {
                return res.status(400).json({
                    message: "projectId is required"
                });
            }

            if (!ObjectId.isValid(projectId)) {
                return res.status(400).json({
                    message: "Invalid project ID"
                });
            }

            const projectObjectId = new ObjectId(projectId);

            // Find project
            const project = await projects.findOne({
                _id: projectObjectId
            });

            if (!project) {
                return res.status(404).json({
                    message: "Project not found"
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

            // Check project access
            if (user.role === "admin" || user.role === "manager") {

                // Allowed

            } else if (user.role === "team_member") {

                const isAssigned = (project.assignedUsers || []).some(
                    id => id.equals(user._id)
                );

                if (!isAssigned) {
                    return res.status(403).json({
                        message: "You do not have access to this project"
                    });
                }

            } else if (user.role === "client") {

                if (!user.clientId || !project.clientId || !project.clientId.equals(user.clientId)) {
                    return res.status(403).json({
                        message: "You do not have access to this project"
                    });
                }

            } else {

                return res.status(403).json({
                    message: "Unauthorized"
                });

            }

            // Get project comments
            const data = await comments.find({
                projectId: projectObjectId
            }).sort({
                createdAt: 1
            }).toArray();

            const authorIds = [
                ...new Map(
                    data.filter(c => c.userId).map(c => [String(c.userId), c.userId])
                ).values()
            ];
            const authors = authorIds.length
                ? await users.find({ _id: { $in: authorIds } }, { projection: { name: 1, role: 1 } }).toArray()
                : [];
            const authorMap = new Map(authors.map(u => [String(u._id), u]));

            const enriched = data.map(c => ({
                ...c,
                authorName: authorMap.get(String(c.userId))?.name || "Unknown user",
                authorRole: authorMap.get(String(c.userId))?.role || ""
            }));

            res.json(enriched);

        } catch (error) {

            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });

        }
    });



    router.patch("/:id", checkAuth, async (req, res) => {
        try {

            // Validate comment ID
            if (!ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid comment ID"
                });
            }

            const commentId = new ObjectId(req.params.id);

            // Find comment
            const existingComment = await comments.findOne({
                _id: commentId
            });

            if (!existingComment) {
                return res.status(404).json({
                    message: "Comment not found"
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

            // Only admin, manager or comment owner
            const isOwner = existingComment.userId.equals(user._id);

            if (
                user.role !== "admin" &&
                user.role !== "manager" &&
                !isOwner
            ) {
                return res.status(403).json({
                    message: "You cannot edit this comment"
                });
            }

            const { message } = req.body;

            if (typeof message !== "string" || message.trim() === "") {
                return res.status(400).json({
                    message: "Message is required"
                });
            }

            // Update comment
            const result = await comments.findOneAndUpdate(
                { _id: commentId },
                {
                    $set: {
                        message: message.trim()
                    }
                },
                {
                    returnDocument: "after"
                }
            );

            if (!result) {
                return res.status(404).json({
                    message: "Comment not found"
                });
            }

            res.json({
                message: "Comment updated successfully",
                comment: result
            });

        } catch (error) {

            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });

        }
    });
    router.delete("/:id", checkAuth, async (req, res) => {
        try {

            // Validate comment ID
            if (!ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid comment ID"
                });
            }

            const commentId = new ObjectId(req.params.id);

            // Find comment
            const existingComment = await comments.findOne({
                _id: commentId
            });

            if (!existingComment) {
                return res.status(404).json({
                    message: "Comment not found"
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

            // Check ownership
            const isOwner = existingComment.userId.equals(user._id);

            if (
                user.role !== "admin" &&
                user.role !== "manager" &&
                !isOwner
            ) {
                return res.status(403).json({
                    message: "You cannot delete this comment"
                });
            }

            // Delete comment
            const result = await comments.deleteOne({
                _id: commentId
            });

            if (result.deletedCount === 0) {
                return res.status(404).json({
                    message: "Comment not found"
                });
            }

            res.json({
                message: "Comment deleted successfully"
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

module.exports = createcommentroute