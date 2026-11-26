
const express = require('express')
const { ObjectId } = require('mongodb')
const checkAuth = require('../middlewares/checkAuth')


function createmeroute(users, checkAuth) {
    const router = express.Router()

    router.get("/", checkAuth, async (req, res) => {

        try {
            const data = await users.findOne(
                {
                    _id: new ObjectId(req.user.userId)
                },
                {
                    projection: {
                        password: 0
                    }
                }
            )
            if (data === null) {
                return res.status(404).json({
                    message: "User not found"
                });
            }
            res.json({
                user: data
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

module.exports = createmeroute