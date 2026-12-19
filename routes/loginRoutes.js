const express = require("express");

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function createloginroute(users, bcrypt, jwt, JWT_SECRET) {
    const router = express.Router();

    router.post("/", async (req, res) => {
        try {
            const { email, password } = req.body || {};

            if (
                typeof email !== "string" ||
                typeof password !== "string" ||
                !email.trim() ||
                !password
            ) {
                return res.status(400).json({
                    message: "All fields are mandatory"
                });
            }

            const normalizedEmail = email.trim().toLowerCase();

            let user = await users.findOne({ email: normalizedEmail });

            // Support any legacy accounts saved before email lowercasing
            if (!user) {
                user = await users.findOne({
                    email: {
                        $regex: `^${escapeRegex(normalizedEmail)}$`,
                        $options: "i"
                    }
                });
            }

            if (!user) {
                return res.status(401).json({
                    message: "Invalid Email or password"
                });
            }

            const ismatch = await bcrypt.compare(password, user.password);

            if (!ismatch) {
                return res.status(401).json({
                    message: "Invalid Email or password"
                });
            }

            const token = jwt.sign(
                {
                    userId: user._id.toString(),
                    email: user.email
                },
                JWT_SECRET,
                { expiresIn: "24h" }
            );

            res.cookie("crmToken", token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                sameSite: "lax",
                maxAge: 24 * 60 * 60 * 1000,
                path: "/"
            });

            return res.status(200).json({
                message: "Login Successfully",
                token: token
            });

        } catch (error) {
            console.error("Login error:", error);
            return res.status(500).json({
                message: "Something went wrong"
            });
        }
    });

    return router;
}

module.exports = createloginroute;