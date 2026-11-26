const express = require("express")
const { ObjectId } = require('mongodb')



const allowedNotificationTypes = [
    "approval",
    "revision",
    "task",
    "file",
    "project",
    "general"
];


function createnotificationroute(checkAuth, checkrole, users, projects, notifications) {

    const router = express.Router()
    
    router.post(
        "/",
        checkAuth,
        checkrole("admin", "manager", "team_member"),
        async (req, res) => {

            try {

                const {
                    recipientId,
                    type,
                    message,
                    projectId,
                    relatedId
                } = req.body;


                // Required fields
                if (!recipientId || !type || !message) {
                    return res.status(400).json({
                        message: "recipientId, type and message are required"
                    });
                }


                // Validate recipientId
                if (!ObjectId.isValid(recipientId)) {
                    return res.status(400).json({
                        message: "Invalid recipientId"
                    });
                }


                // Validate notification type
                if (!allowedNotificationTypes.includes(type)) {
                    return res.status(400).json({
                        message: "Invalid notification type"
                    });
                }


                // Check recipient user
                const recipient = await users.findOne({
                    _id: new ObjectId(recipientId)
                });

                if (!recipient) {
                    return res.status(404).json({
                        message: "Recipient user not found"
                    });
                }


                const newNotification = {
                    recipientId: new ObjectId(recipientId),
                    type,
                    message: message.trim(),
                    isRead: false,
                    createdAt: new Date()
                };


                // Optional projectId
                if (projectId !== undefined) {

                    if (!ObjectId.isValid(projectId)) {
                        return res.status(400).json({
                            message: "Invalid projectId"
                        });
                    }

                    newNotification.projectId = new ObjectId(projectId);
                }


                // Optional relatedId
                if (relatedId !== undefined) {

                    if (!ObjectId.isValid(relatedId)) {
                        return res.status(400).json({
                            message: "Invalid relatedId"
                        });
                    }

                    newNotification.relatedId = new ObjectId(relatedId);
                }


                const result = await notifications.insertOne(
                    newNotification
                );


                const data = await notifications.findOne({
                    _id: result.insertedId
                });


                res.status(201).json({
                    message: "Notification created successfully",
                    notification: data
                });


            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );



    // GET MY NOTIFICATIONS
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


                const data = await notifications
                    .find({
                        recipientId: user._id
                    })
                    .sort({
                        createdAt: -1
                    })
                    .toArray();


                res.status(200).json({
                    notifications: data
                });


            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );



    // MARK ONE NOTIFICATION AS READ
    router.patch(
        "/:id/read",
        checkAuth,
        async (req, res) => {

            try {

                const { id } = req.params;


                // Validate notification ID
                if (!ObjectId.isValid(id)) {
                    return res.status(400).json({
                        message: "Invalid notification ID"
                    });
                }


                const notification = await notifications.findOne({
                    _id: new ObjectId(id)
                });


                if (!notification) {
                    return res.status(404).json({
                        message: "Notification not found"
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


                // Only recipient can mark it as read
                if (!notification.recipientId.equals(user._id)) {
                    return res.status(403).json({
                        message: "You cannot update this notification"
                    });
                }


                const result = await notifications.findOneAndUpdate(
                    {
                        _id: new ObjectId(id),
                        recipientId: user._id
                    },
                    {
                        $set: {
                            isRead: true
                        }
                    },
                    {
                        returnDocument: "after"
                    }
                );


                res.status(200).json({
                    message: "Notification marked as read",
                    notification: result
                });


            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );



    // MARK ALL MY NOTIFICATIONS AS READ
    router.patch(
        "/read-all",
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


                const result = await notifications.updateMany(
                    {
                        recipientId: user._id,
                        isRead: false
                    },
                    {
                        $set: {
                            isRead: true
                        }
                    }
                );


                res.status(200).json({
                    message: "All notifications marked as read",
                    updatedCount: result.modifiedCount
                });


            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );



    // DELETE NOTIFICATION
    router.delete(
        "/:id",
        checkAuth,
        async (req, res) => {

            try {

                const { id } = req.params;


                // Validate ID
                if (!ObjectId.isValid(id)) {
                    return res.status(400).json({
                        message: "Invalid notification ID"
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


                const result = await notifications.deleteOne({
                    _id: new ObjectId(id),
                    recipientId: user._id
                });


                if (result.deletedCount === 0) {
                    return res.status(404).json({
                        message: "Notification not found"
                    });
                }


                res.status(200).json({
                    message: "Notification deleted successfully"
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


module.exports = createnotificationroute