const express = require('express')
const { ObjectId } = require('mongodb')


function createusersroute(checkAuth, client, checkrole, users, emailPattern, bcrypt) {
    const router = express.Router()
    router.get("/", checkAuth, checkrole("admin"), async (req, res) => {

        try {
            const data = await users.find({}).toArray()

            res.json(data)
            console.log(req.user)

        } catch (error) {
            console.log(error)
            res.status(500).json({
                message: "Something is wrong"
            })
        }
    })

    router.patch("/:id/role", checkAuth, checkrole("admin"), async (req, res) => {
        try {
            const id = req.params.id
            const role = req.body.role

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

            const result = await users.findOneAndUpdate(
                { _id: userId },
                {
                    $set: {
                        role: role
                    }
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


    router.patch("/:id/skills", checkAuth, checkrole("admin"), async (req, res) => {
        try {
            const id = req.params.id;
            const skills = req.body.skills;

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({
                    message: "Invalid user"
                });
            }

            if (!Array.isArray(skills)) {
                return res.status(400).json({
                    message: "Skills must be an array"
                });
            }

            const userId = new ObjectId(id);

            const result = await users.findOneAndUpdate(
                { _id: userId },
                {
                    $set: {
                        skills: skills
                    }
                },
                {
                    returnDocument: "after",
                    projection: {
                        password: 0
                    }
                }
            );

            if (!result) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            res.json({
                message: "Skills updated",
                user: result
            });

        } catch (error) {
            console.log(error);
            res.status(500).json({
                message: "Something is wrong"
            });
        }
    });





    router.post("/", checkAuth, checkrole("admin"), async (req, res) => {
        try {
            const { name, email, password, role } = req.body;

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
            if (!emailPattern.test(email)) {
                return res.status(400).json({
                    message: "Please enter a valid email"
                });
            }

            // Check duplicate email
            const existingUser = await users.findOne({
                email: email
            });

            if (existingUser) {
                return res.status(409).json({
                    message: "Email already exists"
                });
            }

            // Hash password
            const hashedPassword = await bcrypt.hash(password, 10);

            // Create user
            const newUser = {
                name: name.trim(),
                email: email.trim().toLowerCase(),
                password: hashedPassword,
                role: role,
                skills: [],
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


            if (!emailPattern.test(email)) {
                return res.status(400).json({
                    message: "Please fill valid Email"
                })
            }


            const emailexist = await users.findOne({
                email: email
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
                name: name,
                email: email,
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



    router.delete("/:id", checkAuth, checkrole("admin"), async (req, res) => {
        try {
            const id = req.params.id;

            if (!ObjectId.isValid(id)) {
                return res.status(400).json({
                    message: "Invalid user ID"
                });
            }

            const userId = new ObjectId(id);

            // Prevent an admin from deleting their own account
            if (userId.equals(new ObjectId(req.user.userId))) {
                return res.status(400).json({
                    message: "You cannot delete your own account"
                });
            }

            const user = await users.findOne({
                _id: userId
            });

            if (!user) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            const result = await users.deleteOne({
                _id: userId
            });

            if (result.deletedCount === 0) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            res.json({
                message: "User deleted successfully"
            });

        } catch (error) {
            console.log(error);

            res.status(500).json({
                message: "Something went wrong"
            });
        }
    });



    return router
}

module.exports = createusersroute