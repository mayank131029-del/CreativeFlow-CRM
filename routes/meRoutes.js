
const express = require("express");
const { ObjectId } = require("mongodb");

function createmeroute(users, checkAuth) {
    const router = express.Router();

    router.get("/", checkAuth, async (req, res) => {
        try {
            if (!ObjectId.isValid(req.user.userId)) {
                return res.status(401).json({
                    message: "Invalid Token"
                });
            }

            const data = await users.findOne(
                { _id: new ObjectId(req.user.userId) },
                { projection: { password: 0 } }
            );

            if (data === null) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            return res.json({
                user: data
            });

        } catch (error) {
            console.error("GET /me error:", error);
            return res.status(500).json({
                message: "Something went wrong"
            });
        }
    });

    return router;
}

module.exports = createmeroute;