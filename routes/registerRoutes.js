const express = require('express')
const { ObjectId} = require('mongodb')

function createregisterroute(users, bcrypt ) {
    const router = express.Router()


    router.post("/", async (req, res) => {


        try {
            const { name, email, password } = req.body

            if (!name || !email || !password) {
                return res.status(400).json({
                    message: "All feilds are mendatory"
                })
            }
            const existemail = await users.findOne({
                email: email
            })
            if (existemail) {
                return res.status(409).json({
                    message: "This email is alredy used"
                })
            }


            const hashedpassword = await bcrypt.hash(password, 10)

            const newuser = {
                name: name,
                email: email,
                password: hashedpassword,
                role: "team_member",
                skill: [],
                createdAt: new Date()
            }
            const result = await users.insertOne(newuser)

            res.status(201).json({
                message: "User Registered",
                userID: result.insertedId
            })

        } catch (error) {
            console.log(error)
            res.status(500).json({
                message: "Somethind is wrong!"
            })
        }

    })
    return router
}

module.exports = createregisterroute


