const express = require('express')
const { ObjectId } = require('mongodb')


function createusersroute(checkAuth, client, checkrole, users, emailPattern, bcrypt, logAudit = () => {}) {
    const router = express.Router()
    router.get("/", checkAuth, checkrole("admin"), async (req, res) => {

        try {
            const data = await users.find(
                {},
                {
                    projection: {
                        password: 0
                    }
                }
            ).toArray();

            res.json(data)

        } catch (error) {
            console.log(error)
            res.status(500).json({
                message: "Something is wrong"
            })
        }
    })


    router.get(
        "/team",
        checkAuth,
        checkrole("admin", "manager"),
        async (req, res) => {
            try {
                const team = await users.find(
                    {
                        role: {
                            $in: ["admin", "manager", "team_member"]
                        }
                    },
                    {
                        projection: {
                            password: 0
                        }
                    }
                ).toArray();

                res.json(team);

            } catch (error) {
                console.log(error);

                res.status(500).json({
                    message: "Something went wrong"
                });
            }
        }
    );


    router.get(
        "/clients",
        checkAuth,
        checkrole("admin", "manager"),
        async (req, res) => {
            try {
                const clientUsers = await users
                    .find(
                        { role: "client" },
                        { projection: { password: 0 } }
                    )
                    .sort({ createdAt: -1 })
                    .toArray();

                const clientIds = [
                    ...new Map(
                        clientUsers
                            .filter(u => u.clientId)
                            .map(u => [String(u.clientId), u.clientId])
                    ).values()
                ];

                const clientDocs = clientIds.length
                    ? await client.find({ _id: { $in: clientIds } }).toArray()
                    : [];
                const clientMap = new Map(clientDocs.map(c => [String(c._id), c]));

                const enriched = clientUsers.map(u => ({
                    ...u,
                    clientName: clientMap.get(String(u.clientId))?.name || "Unlinked",
                    clientCompany: clientMap.get(String(u.clientId))?.company || ""
                }));

                return res.json(enriched);
            } catch (error) {
                console.error("GET /users/clients error:", error);
                return res.status(500).json({ message: "Something went wrong" });
            }
        }
    );

    router.patch("/:id/role", checkAuth, checkrole("admin"), async (req, res) => {
        try {
            const id = req.params.id
            const { role, clientId } = req.body

            const allowedRoles = ["admin", "manager", "team_member", "client"]
            const isallowedRole = allowedRoles.includes(role)

            if (!isallowedRole) {
                return res.status(400).json({
                    message: "Invalid Role"
                })
            }

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({
                    message: "Invalid user"
                })

            }

            const userId = new ObjectId(id)
            const updateFields = { role: role }

            if (role === "client" && clientId !== undefined) {
                if (!ObjectId.isValid(clientId)) {
                    return res.status(400).json({ message: "Invalid client ID" })
                }
                const clientDoc = await client.findOne({ _id: new ObjectId(clientId) })
                if (!clientDoc) {
                    return res.status(404).json({ message: "Client not found" })
                }
                updateFields.clientId = new ObjectId(clientId)
            }

            const result = await users.findOneAndUpdate(
                { _id: userId },
                {
                    $set: updateFields
                },
                {
                    returnDocument: "after",
                    projection: {
                        password: 0
                    }
                }
            )
            if (!result) {
                return res.status(404).json({
                    message: "User not Found"
                })

            }
            logAudit(req, {
                action: "user.role_updated",
                entityType: "user",
                entityId: userId,
                summary: `Changed role of ${result.email} to ${role}`
            });

            res.json({
                message: "Role Updated",
                user: result
            })

        } catch (error) {
            console.log(error);
            res.status(500).json({
                message: "Something is wrong"
            });
        }
    });



    router.patch(
        "/:id",
        checkAuth,
        checkrole("admin", "manager"),
        async (req, res) => {
            try {
                const { id } = req.params;

                if (!ObjectId.isValid(id)) {
                    return res.status(400).json({
                        message: "Invalid staff ID"
                    });
                }

                const staffId = new ObjectId(id);

                // Only edit internal agency accounts
                const staff = await users.findOne({
                    _id: staffId,
                    role: {
                        $in: ["admin", "manager", "team_member"]
                    }
                });

                if (!staff) {
                    return res.status(404).json({
                        message: "Staff member not found"
                    });
                }

                const {
                    name,
                    email,
                    phone,
                    designation,
                    joiningDate,
                    employmentType,
                    compensation,
                    skills
                } = req.body;

                const updates = {};

                if (name !== undefined) {
                    if (typeof name !== "string" || !name.trim()) {
                        return res.status(400).json({
                            message: "Name is required"
                        });
                    }

                    updates.name = name.trim();
                }

                if (email !== undefined) {
                    if (
                        typeof email !== "string" ||
                        !emailPattern.test(email.trim())
                    ) {
                        return res.status(400).json({
                            message: "Please enter a valid email"
                        });
                    }

                    const normalizedEmail = email.trim().toLowerCase();

                    const existingUser = await users.findOne({
                        email: normalizedEmail,
                        _id: { $ne: staffId }
                    });

                    if (existingUser) {
                        return res.status(409).json({
                            message: "Email already exists"
                        });
                    }

                    updates.email = normalizedEmail;
                }

                if (phone !== undefined) {
                    if (typeof phone !== "string") {
                        return res.status(400).json({
                            message: "Phone must be a string"
                        });
                    }

                    updates.phone = phone.trim();
                }

                if (designation !== undefined) {
                    if (typeof designation !== "string") {
                        return res.status(400).json({
                            message: "Designation must be a string"
                        });
                    }

                    updates.designation = designation.trim();
                }

                if (joiningDate !== undefined) {
                    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
                    const date = new Date(`${joiningDate}T00:00:00.000Z`);

                    if (
                        typeof joiningDate !== "string" ||
                        !datePattern.test(joiningDate) ||
                        Number.isNaN(date.getTime()) ||
                        date.toISOString().slice(0, 10) !== joiningDate
                    ) {
                        return res.status(400).json({
                            message: "Invalid joining date. Use YYYY-MM-DD"
                        });
                    }

                    updates.joiningDate = joiningDate;
                }

                const allowedEmploymentTypes = [
                    "monthly",
                    "freelance"
                ];

                if (
                    employmentType !== undefined &&
                    !allowedEmploymentTypes.includes(employmentType)
                ) {
                    return res.status(400).json({
                        message: "Invalid employment type"
                    });
                }

                if (employmentType !== undefined) {
                    updates.employmentType = employmentType;
                }

                if (compensation !== undefined) {
                    if (
                        !compensation ||
                        typeof compensation !== "object" ||
                        Array.isArray(compensation)
                    ) {
                        return res.status(400).json({
                            message: "Invalid compensation details"
                        });
                    }

                    const amount = compensation.amount;
                    const expectedBasis =
                        (employmentType ?? staff.employmentType) === "monthly"
                            ? "monthly"
                            : "per_project";

                    if (
                        amount === "" ||
                        amount === null ||
                        amount === undefined ||
                        !Number.isFinite(Number(amount)) ||
                        Number(amount) <= 0
                    ) {
                        return res.status(400).json({
                            message: "Compensation must be a positive number"
                        });
                    }

                    if (compensation.basis !== expectedBasis) {
                        return res.status(400).json({
                            message: `Compensation basis must be ${expectedBasis}`
                        });
                    }

                    updates.compensation = {
                        amount: Number(amount),
                        basis: compensation.basis
                    };
                } else if (
                    employmentType !== undefined &&
                    employmentType !== staff.employmentType
                ) {
                    return res.status(400).json({
                        message: "Provide updated compensation when changing employment type"
                    });
                }

                if (skills !== undefined) {
                    if (
                        !Array.isArray(skills) ||
                        !skills.every(skill => typeof skill === "string")
                    ) {
                        return res.status(400).json({
                            message: "Skills must be an array of strings"
                        });
                    }

                    updates.skills = skills.map(skill => skill.trim());
                }

                if (Object.keys(updates).length === 0) {
                    return res.status(400).json({
                        message: "No valid fields provided for update"
                    });
                }

                const updatedStaff = await users.findOneAndUpdate(
                    { _id: staffId },
                    { $set: updates },
                    {
                        returnDocument: "after",
                        projection: { password: 0 }
                    }
                );

                res.json({
                    message: "Staff updated successfully",
                    staff: updatedStaff
                });

            } catch (error) {
                console.log(error);

                res.status(500).json({
                    message: "Something went wrong"
                });
            }
        }
    );




    router.post("/", checkAuth, checkrole("admin"), async (req, res) => {
        try {

            const allowedEmploymentTypes = ["monthly", "freelance"];
            const {
                name,
                email,
                password,
                role,
                phone,
                designation,
                joiningDate,
                employmentType,
                compensation,
                skills = []
            } = req.body;

            // Validate required fields
            if (!name || !email || !password || !role) {
                return res.status(400).json({
                    message: "Please fill all required fields"
                });
            }

            // Allow only these roles through this route
            const allowedRoles = ["manager", "team_member"];

            if (!allowedRoles.includes(role)) {
                return res.status(400).json({
                    message: "Invalid role"
                });
            }

            // Validate email
            if (typeof email !== "string" || !emailPattern.test(email.trim())) {
                return res.status(400).json({
                    message: "Please enter a valid email"
                });
            }

            const normalizedEmail = email.trim().toLowerCase();

            // Check duplicate email
            const existingUser = await users.findOne({
                email: normalizedEmail
            });

            if (existingUser) {
                return res.status(409).json({
                    message: "Email already exists"
                });
            }




            if (!joiningDate || !employmentType || !compensation) {
                return res.status(400).json({
                    message: "Joining date, employment type, and compensation are required"
                });
            }

            if (!allowedEmploymentTypes.includes(employmentType)) {
                return res.status(400).json({
                    message: "Invalid employment type"
                });
            }

            // Validate YYYY-MM-DD and ensure it is a real calendar date
            const validDateFormat = /^\d{4}-\d{2}-\d{2}$/;
            const parsedDate = new Date(`${joiningDate}T00:00:00.000Z`);

            if (
                !validDateFormat.test(joiningDate) ||
                Number.isNaN(parsedDate.getTime()) ||
                parsedDate.toISOString().slice(0, 10) !== joiningDate
            ) {
                return res.status(400).json({
                    message: "Joining date must be a valid date in YYYY-MM-DD format"
                });
            }

            const amount = Number(compensation.amount);
            const expectedBasis =
                employmentType === "monthly" ? "monthly" : "per_project";

            if (
                compensation.amount === "" ||
                compensation.amount === null ||
                compensation.amount === undefined ||
                !Number.isFinite(amount) ||
                amount <= 0
            ) {
                return res.status(400).json({
                    message: "Compensation amount must be a positive number"
                });
            }

            if (compensation.basis !== expectedBasis) {
                return res.status(400).json({
                    message: `Compensation basis must be ${expectedBasis}`
                });
            }

            if (!Array.isArray(skills)) {
                return res.status(400).json({
                    message: "Skills must be an array"
                });
            }



            // Hash password
            const hashedPassword = await bcrypt.hash(password, 10);

            // Create user

            const newUser = {
                name: name.trim(),
                email: normalizedEmail,
                password: hashedPassword,
                role: role,
                phone: phone ? phone.trim() : "",
                designation: designation ? designation.trim() : "",
                joiningDate: joiningDate,
                employmentType: employmentType,
                compensation: {
                    amount: Number(compensation.amount),
                    basis: compensation.basis
                },
                skills: skills,
                createdAt: new Date()
            };


            const result = await users.insertOne(newUser);

            res.status(201).json({
                message: "User created successfully",
                userId: result.insertedId
            });

        } catch (error) {
            console.log(error);

            res.status(500).json({
                message: "Something went wrong"
            });
        }
    });



    router.post("/client", checkAuth, checkrole("admin"), async (req, res) => {
        try {

            const { name, email, password, clientId } = req.body;

            if (!name || !email || !password || !clientId) {
                return res.status(400).json({
                    message: "Please fill all required Input first"
                })
            }


            if (typeof name !== "string" || !name.trim() || typeof email !== "string" || typeof password !== "string" || password.length < 8) {
                return res.status(400).json({
                    message: "Valid name, email, and password (min 8 chars) are required"
                })
            }

            const normalizedEmail = email.trim().toLowerCase();

            if (!emailPattern.test(normalizedEmail)) {
                return res.status(400).json({
                    message: "Please fill valid Email"
                })
            }


            const emailexist = await users.findOne({
                email: normalizedEmail
            })


            if (emailexist) {
                return res.status(409).json({
                    message: "Email is already exist"
                })
            }

            const hashedpassword = await bcrypt.hash(password, 10)

            if (!ObjectId.isValid(clientId)) {
                return res.status(400).json({
                    message: "Invalid Client id"
                })
            }

            const clientobjectId = new ObjectId(clientId)

            const clientexist = await client.findOne({
                _id: clientobjectId
            })

            if (!clientexist) {
                return res.status(404).json({
                    message: "Client not Exist"
                })
            }

            const newclientuser = {
                clientId: clientobjectId,
                name: name.trim(),
                email: normalizedEmail,
                password: hashedpassword,
                role: "client",
                skills: [],
                createdAt: new Date()
            }

            const result = await users.insertOne(newclientuser)
            newclientuser._id = result.insertedId

            res.status(201).json({
                message: "Client user created successfully",
                userId: newclientuser._id
            });


        } catch (error) {
            console.log(error);

            res.status(500).json({
                message: "Something is wrong"
            });
        }
    }
    );




    router.delete("/:id", checkAuth, checkrole("admin", "manager"), async (req, res) => {
        try {
            const { id } = req.params;

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({
                    message: "Invalid user ID."
                });
            }

            // Prevent deleting your own account
            if (req.user.id === id || req.user.userId === id) {
                return res.status(400).json({
                    message: "You cannot delete your own account."
                });
            }

            const targetUser = await users.findOne({
                _id: new ObjectId(id)
            });

            if (!targetUser) {
                return res.status(404).json({
                    message: "User not found."
                });
            }

            // Managers can delete team members only
            if (
                req.user.role === "manager" &&
                targetUser.role !== "team_member"
            ) {
                return res.status(403).json({
                    message: "Managers can delete team members only."
                });
            }

            const result = await users.deleteOne({
                _id: new ObjectId(id)
            });

            if (result.deletedCount === 0) {
                return res.status(404).json({
                    message: "User not found."
                });
            }

            logAudit(req, {
                action: "user.deleted",
                entityType: "user",
                entityId: id,
                summary: `Deleted user ${targetUser.email} (${targetUser.role})`
            });

            res.json({
                message: "User deleted successfully."
            });

        } catch (error) {
            console.error("Delete user error:", error);

            res.status(500).json({
                message: "Failed to delete user."
            });
        }
    });


    return router
}

module.exports = createusersroute