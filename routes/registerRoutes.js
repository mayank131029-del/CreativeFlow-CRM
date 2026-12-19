const express = require("express");

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createregisterroute(users, bcrypt) {
    const router = express.Router();

    router.post("/", async (req, res) => {
        try {
            const allowRegister =
                process.env.ALLOW_PUBLIC_REGISTER !== undefined
                    ? process.env.ALLOW_PUBLIC_REGISTER.toLowerCase() === "true"
                    : process.env.NODE_ENV !== "production";

            if (!allowRegister) {
                return res.status(403).json({
                    message: "Public registration is disabled. Contact your administrator."
                });
            }

            const { name, email, password, inviteCode } = req.body || {};

            const requiredInvite = process.env.REGISTER_INVITE_CODE;
            if (requiredInvite && inviteCode !== requiredInvite) {
                return res.status(403).json({
                    message: "A valid invite code is required to register."
                });
            }

            if (
                typeof name !== "string" ||
                typeof email !== "string" ||
                typeof password !== "string" ||
                !name.trim() ||
                !email.trim() ||
                !password
            ) {
                return res.status(400).json({
                    message: "All fields are mandatory"
                });
            }

            const normalizedEmail = email.trim().toLowerCase();

            if (!emailPattern.test(normalizedEmail)) {
                return res.status(400).json({
                    message: "Please enter a valid email address"
                });
            }

            if (password.length < 8) {
                return res.status(400).json({
                    message: "Password must be at least 8 characters long"
                });
            }

            const existemail = await users.findOne({
                email: normalizedEmail
            });

            if (existemail) {
                return res.status(409).json({
                    message: "This email is already used"
                });
            }

            const hashedpassword = await bcrypt.hash(password, 10);

            const newuser = {
                name: name.trim(),
                email: normalizedEmail,
                password: hashedpassword,
                role: "team_member",
                skills: [],
                createdAt: new Date()
            };

            const result = await users.insertOne(newuser);

            return res.status(201).json({
                message: "User Registered",
                userId: result.insertedId
            });

        } catch (error) {
            if (error.code === 11000) {
                return res.status(409).json({
                    message: "This email is already used"
                });
            }
            console.error("Register error:", error);
            return res.status(500).json({
                message: "Something went wrong!"
            });
        }
    });

    return router;
}

module.exports = createregisterroute;


