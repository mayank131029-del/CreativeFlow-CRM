const express = require('express')
const { ObjectId } = require('mongodb')


function createpaymentroute(checkrole, checkAuth, invoices, payments, users) {
    const router = express.Router()

    router.post(
        "/",
        checkAuth,
        checkrole("admin", "manager"),
        async (req, res) => {
            try {

                const {
                    invoiceId,
                    amount,
                    paymentMethod,
                    transactionId,
                    paymentDate,
                    notes
                } = req.body;

                // Required fields
                if (
                    !invoiceId ||
                    amount === undefined ||
                    !paymentMethod
                ) {
                    return res.status(400).json({
                        message: "invoiceId, amount and paymentMethod are required"
                    });
                }

                // Validate invoice ID
                if (!ObjectId.isValid(invoiceId)) {
                    return res.status(400).json({
                        message: "Invalid invoice ID"
                    });
                }

                // Validate amount
                if (
                    typeof amount !== "number" ||
                    amount <= 0
                ) {
                    return res.status(400).json({
                        message: "Amount must be greater than 0"
                    });
                }

                const allowedPaymentMethods = [
                    "cash",
                    "bank_transfer",
                    "upi",
                    "card",
                    "other"
                ];

                if (!allowedPaymentMethods.includes(paymentMethod)) {
                    return res.status(400).json({
                        message: "Invalid payment method"
                    });
                }

                const invoiceObjectId = new ObjectId(invoiceId);

                // Find invoice
                const invoice = await invoices.findOne({
                    _id: invoiceObjectId
                });

                if (!invoice) {
                    return res.status(404).json({
                        message: "Invoice not found"
                    });
                }

                // Get already paid amount
                const paymentData = await payments.aggregate([
                    {
                        $match: {
                            invoiceId: invoiceObjectId
                        }
                    },
                    {
                        $group: {
                            _id: null,
                            totalPaid: {
                                $sum: "$amount"
                            }
                        }
                    }
                ]).toArray();

                const totalPaid = paymentData.length > 0
                    ? paymentData[0].totalPaid
                    : 0;

                const remainingAmount = invoice.amount - totalPaid;

                // Prevent overpayment
                if (amount > remainingAmount) {
                    return res.status(400).json({
                        message: "Payment exceeds remaining invoice amount",
                        invoiceAmount: invoice.amount,
                        totalPaid: totalPaid,
                        remainingAmount: remainingAmount
                    });
                }

                const newPayment = {
                    invoiceId: invoice._id,
                    clientId: invoice.clientId,
                    amount: amount,
                    paymentMethod: paymentMethod,
                    transactionId: transactionId || "",
                    paymentDate: paymentDate
                        ? new Date(paymentDate)
                        : new Date(),
                    notes: notes || "",
                    createdAt: new Date()
                };

                const result = await payments.insertOne(newPayment);

                const newTotalPaid = totalPaid + amount;

                // Automatically mark invoice as paid
                if (newTotalPaid === invoice.amount) {

                    await invoices.updateOne(
                        {
                            _id: invoice._id
                        },
                        {
                            $set: {
                                status: "paid"
                            }
                        }
                    );
                }

                return res.status(201).json({
                    message: "Payment recorded successfully",
                    payment: {
                        _id: result.insertedId,
                        ...newPayment
                    },
                    invoiceAmount: invoice.amount,
                    totalPaid: newTotalPaid,
                    remainingAmount: invoice.amount - newTotalPaid
                });

            } catch (error) {

                console.log(error);

                return res.status(500).json({
                    message: "Something went wrong"
                });
            }
        }
    );




    router.get("/", checkAuth, async (req, res) => {
        try {

            const user = await users.findOne({
                _id: new ObjectId(req.user.userId)
            });

            if (!user) {
                return res.status(404).json({
                    message: "User not found"
                });
            }

            // =====================================
            // ADMIN / MANAGER
            // =====================================

            if (user.role === "admin" || user.role === "manager") {

                const data = await payments
                    .find({})
                    .sort({ paymentDate: -1 })
                    .toArray();

                return res.status(200).json({
                    count: data.length,
                    payments: data
                });
            }


            // =====================================
            // CLIENT
            // =====================================

            if (user.role === "client") {

                if (!user.clientId) {
                    return res.status(400).json({
                        message: "Client account is not linked"
                    });
                }

                const data = await payments
                    .find({
                        clientId: user.clientId
                    })
                    .sort({ paymentDate: -1 })
                    .toArray();

                return res.status(200).json({
                    count: data.length,
                    payments: data
                });
            }


            // =====================================
            // TEAM MEMBER
            // =====================================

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


    router.get("/:id", checkAuth, async (req, res) => {
        try {

            const paymentId = req.params.id;

            if (!ObjectId.isValid(paymentId)) {
                return res.status(400).json({
                    message: "Invalid payment ID"
                });
            }

            const payment = await payments.findOne({
                _id: new ObjectId(paymentId)
            });

            if (!payment) {
                return res.status(404).json({
                    message: "Payment not found"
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

            // Admin / Manager can view any payment
            if (user.role === "admin" || user.role === "manager") {
                return res.status(200).json({
                    payment
                });
            }

            // Client can view only their own payments
            if (user.role === "client") {

                if (!user.clientId) {
                    return res.status(403).json({
                        message: "Client account is not linked"
                    });
                }

                if (!payment.clientId.equals(user.clientId)) {
                    return res.status(403).json({
                        message: "You cannot access this payment"
                    });
                }

                return res.status(200).json({
                    payment
                });
            }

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


    router.delete(
        "/:id",
        checkAuth,
        checkrole("admin"),
        async (req, res) => {
            try {

                const paymentId = req.params.id;

                if (!ObjectId.isValid(paymentId)) {
                    return res.status(400).json({
                        message: "Invalid payment ID"
                    });
                }

                const paymentObjectId = new ObjectId(paymentId);

                const payment = await payments.findOne({
                    _id: paymentObjectId
                });

                if (!payment) {
                    return res.status(404).json({
                        message: "Payment not found"
                    });
                }

                const result = await payments.deleteOne({
                    _id: paymentObjectId
                });

                if (result.deletedCount === 0) {
                    return res.status(404).json({
                        message: "Payment not found"
                    });
                }

                // Recalculate invoice status after deleting payment
                const invoice = await invoices.findOne({
                    _id: payment.invoiceId
                });

                if (invoice) {

                    const paymentData = await payments.aggregate([
                        {
                            $match: {
                                invoiceId: invoice._id
                            }
                        },
                        {
                            $group: {
                                _id: null,
                                totalPaid: {
                                    $sum: "$amount"
                                }
                            }
                        }
                    ]).toArray();

                    const totalPaid = paymentData.length > 0
                        ? paymentData[0].totalPaid
                        : 0;

                    let newStatus = invoice.status;

                    if (totalPaid === 0) {
                        newStatus = "sent";
                    }
                    else if (totalPaid < invoice.amount) {
                        newStatus = "sent";
                    }
                    else if (totalPaid === invoice.amount) {
                        newStatus = "paid";
                    }

                    await invoices.updateOne(
                        {
                            _id: invoice._id
                        },
                        {
                            $set: {
                                status: newStatus
                            }
                        }
                    );
                }

                return res.status(200).json({
                    message: "Payment deleted successfully"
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



module.exports = createpaymentroute