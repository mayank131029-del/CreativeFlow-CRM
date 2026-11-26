const express = require('express')
const { ObjectId } = require('mongodb')

function createinvoicesroute(client, invoices, users, checkAuth, checkrole, projects, counters) {
    const router = express.Router()
    router.post("/", checkAuth, checkrole("admin", "manager"), async (req, res) => {

        try {

            const {
                clientId,
                projectId,
                amount,
                dueDate,
                notes
            } = req.body;

            if (
                !clientId ||
                !projectId ||
                amount === undefined ||
                !dueDate
            ) {
                return res.status(400).json({
                    message: "clientId, projectId, invoiceNumber, amount and dueDate are required"
                });
            }


            if (
                !ObjectId.isValid(clientId) ||
                !ObjectId.isValid(projectId)
            ) {
                return res.status(400).json({
                    message: "Invalid clientId or projectId"
                });
            }


            if (typeof amount !== "number" || amount <= 0) {
                return res.status(400).json({
                    message: "Amount must be a number greater than 0"
                });
            }
            if (
                typeof dueDate !== "string" ||
                !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)
            ) {
                return res.status(400).json({
                    message: "Due date must be in YYYY-MM-DD format"
                });
            }

            const parsedDueDate = new Date(`${dueDate}T00:00:00.000Z`);

            if (
                Number.isNaN(parsedDueDate.getTime()) ||
                parsedDueDate.toISOString().slice(0, 10) !== dueDate
            ) {
                return res.status(400).json({
                    message: "Invalid due date"
                });
            }

            const clientObjectId = new ObjectId(clientId);
            const projectObjectId = new ObjectId(projectId);

            const existingClient = await client.findOne({
                _id: clientObjectId
            });

            if (!existingClient) {
                return res.status(404).json({
                    message: "Client not found"
                });
            }
            console.log("Projects collection:", projects.collectionName);
            const project = await projects.findOne({
                _id: projectObjectId
            });

            if (!project) {
                return res.status(404).json({
                    message: "Project not found"
                });
            }


            if (!project.clientId.equals(clientObjectId)) {
                return res.status(400).json({
                    message: "Project does not belong to this client"
                });
            }


            // Find the highest existing generated invoice number.
            // This preserves numbering if invoices already exist.
            const existingNumbers = await invoices
                .find(
                    { invoiceNumber: { $regex: /^INV-\d+$/ } },
                    { projection: { invoiceNumber: 1 } }
                )
                .toArray();

            const highestExistingNumber = existingNumbers.reduce(
                (highest, invoice) => {
                    const match = invoice.invoiceNumber.match(/^INV-(\d+)$/);
                    return match
                        ? Math.max(highest, Number(match[1]))
                        : highest;
                },
                0
            );

            // Never move the persistent counter backwards.
            await counters.updateOne(
                { _id: "invoiceNumber" },
                { $max: { sequence: highestExistingNumber } },
                { upsert: true }
            );

            // Atomically reserve the next number.
            const counter = await counters.findOneAndUpdate(
                { _id: "invoiceNumber" },
                { $inc: { sequence: 1 } },
                {
                    returnDocument: "after",
                    upsert: true
                }
            );

            const invoiceNumber =
                `INV-${String(counter.sequence).padStart(4, "0")}`;

            const newInvoice = {
                clientId: clientObjectId,
                projectId: projectObjectId,
                invoiceNumber: invoiceNumber,
                amount: amount,
                dueDate: parsedDueDate,
                status: "draft",
                notes: notes || "",
                createdAt: new Date()
            };

            const result = await invoices.insertOne(newInvoice);

            const createdInvoice = {
                _id: result.insertedId,
                ...newInvoice
            };


            return res.status(201).json({
                message: "Invoice created successfully",
                invoice: createdInvoice
            });


        } catch (error) {
            console.log(error)
            res.status(500).json({
                message: "Something is wrong"
            })
        }
    })



    async function updateOverdueInvoices() {
        await invoices.updateMany(
            {
                dueDate: { $lt: new Date() },
                status: "sent"
            },
            {
                $set: { status: "overdue" }
            }
        );
    }



    router.get("/", checkAuth, async (req, res) => {
        try {


            await updateOverdueInvoices()

            const user = await users.findOne({
                _id: new ObjectId(req.user.userId)
            });

            if (!user) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            let query = {};


            if (user.role === "admin" || user.role === "manager") {
                query = {};
            }

            else if (user.role === "client") {

                if (!user.clientId) {
                    return res.status(400).json({
                        message: "Client account is not linked to a client"
                    });
                }

                query = {
                    clientId: user.clientId
                };
            }


            else {
                return res.status(403).json({
                    message: "Unauthorized"
                });
            }

            const data = await invoices
                .find(query)
                .sort({ createdAt: -1 })
                .toArray();

            return res.status(200).json({
                count: data.length,
                invoices: data
            });

        } catch (error) {

            console.log(error);

            return res.status(500).json({
                message: "Something went wrong"
            });
        }
    });


    router.get("/:id", checkAuth, async (req, res) => {
        try {

            const invoiceId = req.params.id;

            if (!ObjectId.isValid(invoiceId)) {
                return res.status(400).json({
                    message: "Invalid invoice ID"
                });
            }

            const invoice = await invoices.findOne({
                _id: new ObjectId(invoiceId)
            });

            if (!invoice) {
                return res.status(404).json({
                    message: "Invoice not found"
                });
            }

            const user = await users.findOne({
                _id: new ObjectId(req.user.userId)
            });

            if (!user) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            // Admin / Manager can view any invoice
            if (user.role === "admin" || user.role === "manager") {
                return res.status(200).json({
                    invoice
                });
            }

            // Client can only view their own client's invoices
            if (user.role === "client") {

                if (!user.clientId) {
                    return res.status(403).json({
                        message: "Client account is not linked"
                    });
                }

                if (!invoice.clientId.equals(user.clientId)) {
                    return res.status(403).json({
                        message: "You cannot access this invoice"
                    });
                }

                return res.status(200).json({
                    invoice
                });
            }

            // Team member and other roles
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




    router.patch(
        "/:id",
        checkAuth,
        checkrole("admin", "manager"),
        async (req, res) => {
            try {

                const invoiceId = req.params.id;

                if (!ObjectId.isValid(invoiceId)) {
                    return res.status(400).json({
                        message: "Invalid invoice ID"
                    });
                }

                const invoiceObjectId = new ObjectId(invoiceId);

                const invoice = await invoices.findOne({
                    _id: invoiceObjectId
                });

                if (!invoice) {
                    return res.status(404).json({
                        message: "Invoice not found"
                    });
                }

                const {
                    invoiceNumber,
                    amount,
                    dueDate,
                    status,
                    notes
                } = req.body;

                const updateData = {};

                if (invoiceNumber !== undefined) {

                    if (!invoiceNumber.trim()) {
                        return res.status(400).json({
                            message: "Invoice number cannot be empty"
                        });
                    }

                    const existingInvoice = await invoices.findOne({
                        invoiceNumber: invoiceNumber.trim(),
                        _id: { $ne: invoiceObjectId }
                    });

                    if (existingInvoice) {
                        return res.status(409).json({
                            message: "Invoice number already exists"
                        });
                    }

                    updateData.invoiceNumber = invoiceNumber.trim();
                }

                if (amount !== undefined) {

                    if (typeof amount !== "number" || amount <= 0) {
                        return res.status(400).json({
                            message: "Amount must be a number greater than 0"
                        });
                    }

                    updateData.amount = amount;
                }


                if (dueDate !== undefined) {

                    if (
                        typeof dueDate !== "string" ||
                        !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)
                    ) {
                        return res.status(400).json({
                            message: "Due date must be in YYYY-MM-DD format"
                        });
                    }

                    const parsedDueDate = new Date(`${dueDate}T00:00:00.000Z`);

                    if (
                        Number.isNaN(parsedDueDate.getTime()) ||
                        parsedDueDate.toISOString().slice(0, 10) !== dueDate
                    ) {
                        return res.status(400).json({
                            message: "Invalid due date"
                        });
                    }

                    updateData.dueDate = parsedDueDate;
                }


                if (status !== undefined) {

                    const allowedInvoiceStatuses = [
                        "draft",
                        "sent",
                        "paid",
                        "overdue",
                        "cancelled"
                    ];

                    if (!allowedInvoiceStatuses.includes(status)) {
                        return res.status(400).json({
                            message: "Invalid invoice status"
                        });
                    }

                    updateData.status = status;
                }

                if (notes !== undefined) {
                    updateData.notes = notes;
                }

                if (Object.keys(updateData).length === 0) {
                    return res.status(400).json({
                        message: "No fields to update"
                    });
                }

                const result = await invoices.findOneAndUpdate(
                    {
                        _id: invoiceObjectId
                    },
                    {
                        $set: updateData
                    },
                    {
                        returnDocument: "after"
                    }
                );

                return res.status(200).json({
                    message: "Invoice updated successfully",
                    invoice: result
                });

            } catch (error) {

                console.log(error);

                return res.status(500).json({
                    message: "Something went wrong"
                });
            }
        }
    );

    router.delete(
        "/:id",
        checkAuth,
        checkrole("admin"),
        async (req, res) => {
            try {

                const invoiceId = req.params.id;

                if (!ObjectId.isValid(invoiceId)) {
                    return res.status(400).json({
                        message: "Invalid invoice ID"
                    });
                }

                const invoiceObjectId = new ObjectId(invoiceId);

                const invoice = await invoices.findOne({
                    _id: invoiceObjectId
                });

                if (!invoice) {
                    return res.status(404).json({
                        message: "Invoice not found"
                    });
                }

                const result = await invoices.deleteOne({
                    _id: invoiceObjectId
                });

                if (result.deletedCount === 0) {
                    return res.status(404).json({
                        message: "Invoice not found"
                    });
                }

                return res.status(200).json({
                    message: "Invoice deleted successfully"
                });

            } catch (error) {

                console.log(error);

                return res.status(500).json({
                    message: "Something went wrong"
                });
            }
        }
    );

    return router
}

module.exports = createinvoicesroute