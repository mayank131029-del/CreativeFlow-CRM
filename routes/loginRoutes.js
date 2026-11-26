const express = require('express')

const { ObjectId, MongoBulkWriteError } = require('mongodb')

function createloginroute(users, bcrypt, jwt, JWT_SECRET) {
    const router = express.Router()
    router.post("/", async (req, res) => {
        try {

            const { email, password } = req.body

            if (!email || !password) {
                return res.status(400).json({
                    message: "All feilds are mendatory"
                })
            }

            const user = await users.findOne({
                email: email
            })
            console.log("Login user ID:", user?._id);
            console.log("Login users collection:", users.collectionName);
            if (!user) {
                return res.status(401).json({
                    message: "Invalid Email or password"
                })
            }

            const ismatch = await bcrypt.compare(password, user.password)


            if (!ismatch) {
                return res.status(401).json({
                    message: "Invalid Email or password"
                })
            }
            const token = jwt.sign(
                {
                    userId: user._id,
                    email: user.email
                },
                JWT_SECRET
            )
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
            })



        } catch (error) {
            console.log(error)
            res.status(500).json({
                message: "Something is wrong"
            })
        }
    })
    return router
}


module.exports = createloginroute