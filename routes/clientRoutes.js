const express = require('express')
const getPagination = require("../utils/pagination");
const getSorting = require("../utils/sorting");
const getClientQuery = require("../utils/clientQuery");

const { ObjectId } = require("mongodb");

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createclientroutes(checkAuth, checkrole, clientcollection, logAudit = () => {}) {
    const router = express.Router()


    router.get("/", checkAuth, checkrole("admin", "manager"), async (req, res) => {

        try {
            const { search, company, page = 1, limit = 10, sort = "createdAt",
                order = "desc" } = req.query



            const sorting = getSorting(sort, order)
            if (!sorting) {
                return res.status(400).json({
                    message: "Invalid sorting"
                });
            }

            const { sort: sortField, sortOrder } = sorting;

            const pagination = getPagination(page, limit);

            if (!pagination) {
                return res.status(400).json({
                    message: "Invalid pagination"
                });
            }
            const { pageNumber, limitNumber, skip } = pagination;

            const query = getClientQuery(search, company);

            const totalClients = await clientcollection.countDocuments(query);
            const totalPages = Math.ceil(totalClients / limitNumber);

            const data = await clientcollection.find(query).sort({ [sortField]: sortOrder }).skip(skip).limit(limitNumber).toArray()

            res.json({
                page: pageNumber,
                limit: limitNumber,
                totalClients,
                totalPages,
                data
            });
        } catch (error) {

            console.log(error)
            res.status(500).json({
                message: "Something is wrong"
            })

        }
    })

    router.post("/", checkAuth, checkrole("admin"), async (req, res) => {

        try {

            if (!req.body.name || !req.body.company || !req.body.email) {
                return res.status(400).json({
                    message: "All fields are required"
                })
            }

            if (typeof req.body.name !== "string" ||
                typeof req.body.company !== "string" ||
                typeof req.body.email !== "string") {
                return res.status(400).json({
                    message: "All fields must be a string"
                })
            }

            if (req.body.name.trim() === "" ||
                req.body.company.trim() === "" ||
                req.body.email.trim() === "") {
                return res.status(400).json({
                    message: "Fields cann't be empty"
                })

            }
            const email = req.body.email.trim().toLowerCase();
            const name = req.body.name.trim()
            const company = req.body.company.trim()

            if (!emailPattern.test(email)) {
                return res.status(400).json({
                    message: "Enter a valid email"

                })
            }

            const existingemail = await clientcollection.findOne({
                email: email
            })
            if (existingemail) {
                return res.status(409).json({
                    message: "A client with this email already exists"
                })
            }

            const newclient = {
                name,
                company,
                email,
                createdAt: new Date()
            }

            const result = await clientcollection.insertOne(newclient)
            newclient._id = result.insertedId

            res.status(201).json({
                message: "client Reveived!",
                client: newclient
            })
        }
        catch (error) {
            console.log(error)
            if (error.code === 11000) {
                return res.status(409).json({
                    message: "A client with this email already exists"
                });
            }
            res.status(500).json({
                message: "Something is wrong"
            })

        }

    })

    router.put("/:id", checkAuth, checkrole("admin", "manager"), async (req, res) => {

        try {

            if (!ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid Client id"
                })
            }

            const clientid = new ObjectId(req.params.id)

            if (!req.body.name || !req.body.company || !req.body.email) {
                return res.status(400).json({
                    message: "All fields are required"
                });
            }

            if (typeof req.body.name !== "string" ||
                typeof req.body.company !== "string" ||
                typeof req.body.email !== "string") {
                return res.status(400).json({
                    message: "All fields must be a string"
                })
            }

            if (req.body.name.trim() === "" ||
                req.body.company.trim() === "" ||
                req.body.email.trim() === "") {
                return res.status(400).json({
                    message: "Fields cann't be empty"
                })

            }

            const name = req.body.name.trim()
            const company = req.body.company.trim()
            const email = req.body.email.trim().toLowerCase()

            if (!emailPattern.test(email)) {
                return res.status(400).json({
                    message: "Enter a valid email"

                })
            }

            const existingemail = await clientcollection.findOne({
                email: email,
                _id: { $ne: clientid }
            })
            if (existingemail) {
                return res.status(409).json({
                    message: "A client with this email already exists"
                })
            }

            const result = await clientcollection.findOneAndUpdate(
                { _id: clientid },
                {
                    $set: {

                        name: name,
                        company: company,
                        email: email
                    }
                },
                {
                    returnDocument: "after"
                })

            if (!result) {
                return res.status(404).json({
                    message: "Client not found"
                })
            }

            res.json({
                message: "Client Updated",
                client: result
            })
        }
        catch (error) {

            console.log(error)
            if (error.code === 11000) {
                return res.status(409).json({
                    message: "A client with this email already exists"
                });
            }   
            res.status(500).json({
                message: "Something is wrong"
            })
        }



    })

    router.delete("/:id", checkAuth, checkrole("admin"), async (req, res) => {

        try {

            if (!ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid Client Id"
                })
            }

            const clientid = new ObjectId(req.params.id)
            const result = await clientcollection.deleteOne({
                _id: clientid
            })
            if (result.deletedCount === 0) {
                return res.status(404).json({
                    message: "Client not found"
                })
            }


            logAudit(req, {
                action: "client.deleted",
                entityType: "client",
                entityId: clientid,
                summary: `Deleted client ${clientid}`
            });

            res.json({
                message: "Client Deleted",
                client: result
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





module.exports = createclientroutes




