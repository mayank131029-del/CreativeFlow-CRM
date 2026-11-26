const express = require('express')
const { ObjectId } = require("mongodb");

const { sendEmail } = require("../utils/email");



const allowedTaskStatuses = [
    "todo",
    "in_progress",
    "review",
    "completed",
    "on_hold"
];

const allowedPriorities = [
    "low",
    "medium",
    "high",
    "urgent"
];


function createtaskroute(checkAuth, checkrole, client, projects, tasks, users, notifications) {
    const router = express.Router()


    router.post(
        "/",
        checkAuth,
        checkrole("admin", "manager"),
        async (req, res) => {

            try {

                const {
                    title,
                    projectId,
                    assignedTo,
                    description,
                    status,
                    priority,
                    deadline
                } = req.body;


                // =========================
                // REQUIRED FIELDS
                // =========================

                if (!title || !projectId || !assignedTo) {
                    return res.status(400).json({
                        message: "title, projectId and assignedTo are required"
                    });
                }


                // =========================
                // VALIDATE PROJECT ID
                // =========================

                if (!ObjectId.isValid(projectId)) {
                    return res.status(400).json({
                        message: "Invalid projectId"
                    });
                }

                const projectObjectId = new ObjectId(projectId);


                // =========================
                // VALIDATE ASSIGNED USER ID
                // =========================

                if (!ObjectId.isValid(assignedTo)) {
                    return res.status(400).json({
                        message: "Invalid assignedTo"
                    });
                }

                const assignedUserId = new ObjectId(assignedTo);


                // =========================
                // CHECK PROJECT
                // =========================

                const project = await projects.findOne({
                    _id: projectObjectId
                });

                if (!project) {
                    return res.status(404).json({
                        message: "Project not found"
                    });
                }


                // =========================
                // CHECK ASSIGNED USER
                // =========================

                const assignedUser = await users.findOne({
                    _id: assignedUserId
                });

                if (!assignedUser) {
                    return res.status(404).json({
                        message: "Assigned user not found"
                    });
                }


                // Only team members can be assigned tasks
                if (assignedUser.role !== "team_member") {
                    return res.status(400).json({
                        message: "Tasks can only be assigned to team members"
                    });
                }


                // Make sure team member belongs to project
                const isAssignedToProject = project.assignedUsers.some(
                    id => id.equals(assignedUser._id)
                );

                if (!isAssignedToProject) {
                    return res.status(400).json({
                        message: "Team member is not assigned to this project"
                    });
                }


                // =========================
                // VALIDATE STATUS
                // =========================

                const taskStatus = status || "todo";

                if (!allowedTaskStatuses.includes(taskStatus)) {
                    return res.status(400).json({
                        message: "Invalid task status"
                    });
                }


                // =========================
                // VALIDATE PRIORITY
                // =========================

                const taskPriority = priority || "medium";

                if (!allowedPriorities.includes(taskPriority)) {
                    return res.status(400).json({
                        message: "Invalid task priority"
                    });
                }


                // =========================
                // CREATE TASK
                // =========================

                const newTask = {
                    title: title.trim(),
                    projectId: projectObjectId,
                    assignedTo: assignedUser._id,
                    description: description || "",
                    status: taskStatus,
                    priority: taskPriority,
                    deadline: deadline
                        ? new Date(deadline)
                        : null,
                    createdAt: new Date()
                };


                const result = await tasks.insertOne(
                    newTask
                );


                const task = await tasks.findOne({
                    _id: result.insertedId
                });


                // =========================
                // CREATE NOTIFICATION
                // =========================

                await notifications.insertOne({
                    recipientId: assignedUser._id,
                    type: "task",
                    message: `You have been assigned a new task: ${task.title}`,
                    projectId: project._id,
                    relatedId: task._id,
                    isRead: false,
                    createdAt: new Date()
                });


                try {
                    if (assignedUser.email) {
                        await sendEmail({
                            to: assignedUser.email,
                            subject: `New Task Assigned: ${task.title}`,
                            text: `
                                Hello ${assignedUser.name},

                                A new task has been assigned to you in CreativeFlow CRM.

                                Task: ${task.title}
                                Project: ${project.name || project.title || "Your project"}
                                Priority: ${task.priority}                                                                                                                           
                                Status: ${task.status}
                                Deadline: ${task.deadline
                                    ? new Date(task.deadline).toLocaleDateString("en-IN")
                                    : "Not specified"
                                }

                                Please log in to CreativeFlow CRM to view the task details.

                                CreativeFlow CRM
                               `.trim()
                        });

                        console.log(`Task assignment email sent to ${assignedUser.email}`);
                    }
                } catch (emailError) {
                    console.error("Task assignment email failed:", emailError.message);
                }

                // =========================
                // RESPONSE
                // =========================

                res.status(201).json({
                    message: "Task created successfully",
                    task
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



            const userId = new ObjectId(req.user.userId);
            const user = await users.findOne({ _id: userId });


            let data;

            // Admin and Manager can see all tasks
            if (user.role === "admin" || user.role === "manager") {

                data = await tasks.find({}).toArray();

            }

            // Team Member can see only their assigned tasks
            else if (user.role === "team_member") {

                data = await tasks.find({
                    assignedTo: new ObjectId(req.user.userId)
                }).toArray();

            }

            // Clients should not see internal agency tasks
            else if (user.role === "client") {

                return res.status(403).json({
                    message: "Clients cannot access internal tasks"
                });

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

            const { id } = req.params;

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({
                    message: "Invalid task ID"
                });
            }

            const taskId = new ObjectId(id);

            const task = await tasks.findOne({
                _id: taskId
            });

            if (!task) {
                return res.status(404).json({
                    message: "Task not found"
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

            // Admin and Manager
            if (user.role === "admin" || user.role === "manager") {
                return res.json(task);
            }

            // Team Member
            if (user.role === "team_member") {

                if (!task.assignedTo.equals(user._id)) {
                    return res.status(403).json({
                        message: "You are not assigned to this task"
                    });
                }

                return res.json(task);
            }

            // Client
            if (user.role === "client") {
                return res.status(403).json({
                    message: "Clients cannot access internal tasks"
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
    });


    router.patch("/:id", checkAuth, async (req, res) => {
        try {
            const taskId = req.params.id;

            if (!ObjectId.isValid(taskId)) {
                return res.status(400).json({
                    message: "Invalid task ID"
                });
            }

            const taskObjectId = new ObjectId(taskId);

            const user = await users.findOne({
                _id: new ObjectId(req.user.userId)
            });

            if (!user) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            const task = await tasks.findOne({
                _id: taskObjectId
            });

            if (!task) {
                return res.status(404).json({
                    message: "Task not found"
                });
            }

            // Check task access
            if (user.role === "admin" || user.role === "manager") {
                // Admin and manager can update any task
            }
            else if (user.role === "team_member") {

                if (
                    !task.assignedTo ||
                    !task.assignedTo.equals(user._id)
                ) {
                    return res.status(403).json({
                        message: "You can only update your assigned tasks"
                    });
                }

            }
            else {
                return res.status(403).json({
                    message: "Unauthorized"
                });
            }
            // Team Members can update only task status
            if (user.role === "team_member") {
                const requestedFields = Object.keys(req.body);

                const invalidFields = requestedFields.filter(
                    field => field !== "status"
                );

                if (invalidFields.length > 0) {
                    return res.status(403).json({
                        message: "Team Members can only update task status"
                    });
                }
            }

            const {
                title,
                description,
                status,
                priority,
                deadline
            } = req.body;

            const updateData = {};

            if (title !== undefined) {
                if (!title.trim()) {
                    return res.status(400).json({
                        message: "Title cannot be empty"
                    });
                }

                updateData.title = title.trim();
            }

            if (description !== undefined) {
                updateData.description = description;
            }

            if (status !== undefined) {

                const allowedTaskStatuses = [
                    "todo",
                    "in_progress",
                    "review",
                    "completed",
                    "on_hold"
                ];

                if (!allowedTaskStatuses.includes(status)) {
                    return res.status(400).json({
                        message: "Invalid task status"
                    });
                }

                updateData.status = status;
            }

            if (priority !== undefined) {

                const allowedPriorities = [
                    "low",
                    "medium",
                    "high",
                    "urgent"
                ];

                if (!allowedPriorities.includes(priority)) {
                    return res.status(400).json({
                        message: "Invalid task priority"
                    });
                }

                updateData.priority = priority;
            }

            if (deadline !== undefined) {
                updateData.deadline = deadline
                    ? new Date(deadline)
                    : null;
            }

            if (Object.keys(updateData).length === 0) {
                return res.status(400).json({
                    message: "No fields to update"
                });
            }

            // Store old status before updating
            const oldStatus = task.status;

            const result = await tasks.findOneAndUpdate(
                {
                    _id: taskObjectId
                },
                {
                    $set: updateData
                },
                {
                    returnDocument: "after"
                }
            );

            const updatedTask = result;

            // --------------------------------
            // TASK STATUS NOTIFICATION
            // --------------------------------

            if (
                user.role === "team_member" &&
                status !== undefined &&
                oldStatus !== status &&
                (status === "completed" || status === "review")
            ) {

                const project = await projects.findOne({
                    _id: task.projectId
                });

                if (project) {

                    const managers = await users.find({
                        role: {
                            $in: ["admin", "manager"]
                        }
                    }).toArray();

                    if (managers.length > 0) {

                        const notificationData = managers.map(manager => ({
                            recipientId: manager._id,
                            type: "task",
                            message: `${user.name} changed task "${updatedTask.title}" to ${status}`,
                            projectId: project._id,
                            relatedId: updatedTask._id,
                            isRead: false,
                            createdAt: new Date()
                        }));

                        await notifications.insertMany(
                            notificationData
                        );
                    }
                }
            }

            return res.status(200).json({
                message: "Task updated successfully",
                task: updatedTask
            });

        } catch (error) {

            console.log(error);

            return res.status(500).json({
                message: "Something went wrong"
            });
        }
    });


    router.patch(
        "/:id/assign",
        checkAuth,
        checkrole("admin", "manager"),
        async (req, res) => {

            try {

                const { id } = req.params;
                const { assignedTo } = req.body;


                // =========================
                // VALIDATE TASK ID
                // =========================

                if (!ObjectId.isValid(id)) {
                    return res.status(400).json({
                        message: "Invalid task ID"
                    });
                }


                // =========================
                // VALIDATE USER ID
                // =========================

                if (!assignedTo) {
                    return res.status(400).json({
                        message: "assignedTo is required"
                    });
                }

                if (!ObjectId.isValid(assignedTo)) {
                    return res.status(400).json({
                        message: "Invalid assignedTo"
                    });
                }


                const taskObjectId = new ObjectId(id);
                const assignedUserId = new ObjectId(assignedTo);


                // =========================
                // FIND TASK
                // =========================

                const task = await tasks.findOne({
                    _id: taskObjectId
                });

                if (!task) {
                    return res.status(404).json({
                        message: "Task not found"
                    });
                }


                // =========================
                // FIND PROJECT
                // =========================

                const project = await projects.findOne({
                    _id: task.projectId
                });

                if (!project) {
                    return res.status(404).json({
                        message: "Project not found"
                    });
                }


                // =========================
                // FIND USER
                // =========================

                const assignedUser = await users.findOne({
                    _id: assignedUserId
                });

                if (!assignedUser) {
                    return res.status(404).json({
                        message: "User not found"
                    });
                }


                // Only team members
                if (assignedUser.role !== "team_member") {
                    return res.status(400).json({
                        message: "Tasks can only be assigned to team members"
                    });
                }


                // =========================
                // CHECK PROJECT ASSIGNMENT
                // =========================

                const isAssignedToProject = project.assignedUsers.some(
                    userId => userId.equals(assignedUser._id)
                );

                if (!isAssignedToProject) {
                    return res.status(400).json({
                        message: "Team member is not assigned to this project"
                    });
                }


                // =========================
                // CHECK SAME USER
                // =========================

                if (
                    task.assignedTo &&
                    task.assignedTo.equals(assignedUser._id)
                ) {
                    return res.status(400).json({
                        message: "Task is already assigned to this user"
                    });
                }


                // =========================
                // UPDATE TASK
                // =========================

                const result = await tasks.findOneAndUpdate(
                    {
                        _id: taskObjectId
                    },
                    {
                        $set: {
                            assignedTo: assignedUser._id
                        }
                    },
                    {
                        returnDocument: "after"
                    }
                );


                // =========================
                // CREATE NOTIFICATION
                // =========================

                await notifications.insertOne({
                    recipientId: assignedUser._id,
                    type: "task",
                    message: `You have been assigned a task: ${task.title}`,
                    projectId: project._id,
                    relatedId: task._id,
                    isRead: false,
                    createdAt: new Date()
                });


                // =========================
                // RESPONSE
                // =========================

                res.status(200).json({
                    message: "Task assigned successfully",
                    task: result
                });


            } catch (error) {

                console.log(error);

                res.status(500).json({
                    message: "Something is wrong"
                });
            }
        }
    );


    router.delete(
        "/:id",
        checkAuth,
        checkrole("admin"),
        async (req, res) => {
            try {


                if (!ObjectId.isValid(req.params.id)) {
                    return res.status(400).json({
                        message: "Invalid task ID"
                    });
                }

                const taskId = new ObjectId(req.params.id);

                const result = await tasks.deleteOne({
                    _id: taskId
                });


                if (result.deletedCount === 0) {
                    return res.status(404).json({
                        message: "Task not found"
                    });
                }

                res.json({
                    message: "Task deleted successfully"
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

module.exports = createtaskroute