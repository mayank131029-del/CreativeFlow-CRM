const express = require('express')
const { ObjectId} = require('mongodb')


function createdashboardroute(users, client, projects, tasks,approvals, revisions, notifications, checkAuth, checkrole) {

    const router = express.Router()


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

            // =========================================
            // ADMIN / MANAGER DASHBOARD
            // =========================================

            if (user.role === "admin" || user.role === "manager") {

                const totalClients = await client.countDocuments();

                const totalProjects = await projects.countDocuments();

                const activeProjects = await projects.countDocuments({
                    status: "active"
                });

                const totalTasks = await tasks.countDocuments();

                const completedTasks = await tasks.countDocuments({
                    status: "completed"
                });

                const pendingApprovals = await approvals.countDocuments({
                    status: "pending"
                });

                const pendingRevisions = await revisions.countDocuments({
                    status: {
                        $in: ["pending", "in_progress"]
                    }
                });

                const unreadNotifications = await notifications.countDocuments({
                    recipientId: user._id,
                    isRead: false
                });

                const recentProjects = await projects
                    .find({})
                    .sort({ createdAt: -1 })
                    .limit(5)
                    .toArray();

                const upcomingTasks = await tasks
                    .find({
                        deadline: {
                            $ne: null
                        },
                        status: {
                            $ne: "completed"
                        }
                    })
                    .sort({ deadline: 1 })
                    .limit(5)
                    .toArray();

                return res.status(200).json({
                    role: user.role,
                    clients: totalClients,
                    projects: totalProjects,
                    activeProjects: activeProjects,
                    tasks: totalTasks,
                    completedTasks: completedTasks,
                    pendingApprovals: pendingApprovals,
                    pendingRevisions: pendingRevisions,
                    unreadNotifications: unreadNotifications,
                    recentProjects: recentProjects,
                    upcomingTasks: upcomingTasks
                });
            }


            // =========================================
            // TEAM MEMBER DASHBOARD
            // =========================================

            if (user.role === "team_member") {

                const assignedProjects = await projects.find({
                    assignedUsers: user._id
                }).toArray();

                const projectIds = assignedProjects.map(
                    project => project._id
                );

                const assignedTasks = await tasks.find({
                    assignedTo: user._id
                }).toArray();

                const completedTasks = await tasks.countDocuments({
                    assignedTo: user._id,
                    status: "completed"
                });

                const pendingTasks = await tasks.countDocuments({
                    assignedTo: user._id,
                    status: {
                        $in: ["todo", "in_progress", "review", "on_hold"]
                    }
                });

                const pendingApprovals = await approvals.countDocuments({
                    projectId: {
                        $in: projectIds
                    },
                    status: "pending"
                });

                const pendingRevisions = await revisions.countDocuments({
                    projectId: {
                        $in: projectIds
                    },
                    status: {
                        $in: ["pending", "in_progress"]
                    }
                });

                const unreadNotifications = await notifications.countDocuments({
                    recipientId: user._id,
                    isRead: false
                });

                const recentProjects = await projects
                    .find({
                        assignedUsers: user._id
                    })
                    .sort({ createdAt: -1 })
                    .limit(5)
                    .toArray();

                const upcomingTasks = await tasks
                    .find({
                        assignedTo: user._id,
                        deadline: {
                            $ne: null
                        },
                        status: {
                            $ne: "completed"
                        }
                    })
                    .sort({ deadline: 1 })
                    .limit(5)
                    .toArray();

                return res.status(200).json({
                    role: user.role,
                    projects: assignedProjects.length,
                    tasks: assignedTasks.length,
                    completedTasks: completedTasks,
                    pendingTasks: pendingTasks,
                    pendingApprovals: pendingApprovals,
                    pendingRevisions: pendingRevisions,
                    unreadNotifications: unreadNotifications,
                    recentProjects: recentProjects,
                    upcomingTasks: upcomingTasks
                });
            }


            // =========================================
            // CLIENT DASHBOARD
            // =========================================

            if (user.role === "client") {

                if (!user.clientId) {
                    return res.status(400).json({
                        message: "Client account is not linked to a client"
                    });
                }

                const clientProjects = await projects.find({
                    clientId: user.clientId
                }).toArray();

                const projectIds = clientProjects.map(
                    project => project._id
                );

                const activeProjects = await projects.countDocuments({
                    clientId: user.clientId,
                    status: "active"
                });

                const pendingApprovals = await approvals.countDocuments({
                    projectId: {
                        $in: projectIds
                    },
                    status: "pending"
                });

                const pendingRevisions = await revisions.countDocuments({
                    projectId: {
                        $in: projectIds
                    },
                    status: {
                        $in: ["pending", "in_progress"]
                    }
                });

                const unreadNotifications = await notifications.countDocuments({
                    recipientId: user._id,
                    isRead: false
                });

                const recentProjects = await projects
                    .find({
                        clientId: user.clientId
                    })
                    .sort({ createdAt: -1 })
                    .limit(5)
                    .toArray();

                return res.status(200).json({
                    role: user.role,
                    projects: clientProjects.length,
                    activeProjects: activeProjects,
                    pendingApprovals: pendingApprovals,
                    pendingRevisions: pendingRevisions,
                    unreadNotifications: unreadNotifications,
                    recentProjects: recentProjects
                });
            }


            return res.status(403).json({
                message: "Unauthorized"
            });

        } catch (error) {

            console.log(error);

            return res.status(500).json({
                message: "Something went wrong"
            });
        }
    });




    return router

}

module.exports = createdashboardroute