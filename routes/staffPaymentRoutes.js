const express = require("express");
const { ObjectId } = require("mongodb");

const allowedPaymentTypes = ["monthly", "project"];
const allowedStatuses = ["pending", "paid", "overdue"];
const allowedMethods = ["bank_transfer", "upi", "cash", "cheque", "other", ""];

function isValidDateString(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function createStaffPaymentRoute(checkAuth, checkrole, staffPayments, users, logAudit = () => {}) {
    const router = express.Router();

    async function markOverdueStaffPayments() {
        const todayStart = new Date();
        todayStart.setUTCHours(0, 0, 0, 0);

        await staffPayments.updateMany(
            {
                status: "pending",
                dueDate: { $lt: todayStart }
            },
            {
                $set: { status: "overdue", updatedAt: new Date() }
            }
        );
    }

    async function enrichWithStaffDetails(records) {
        const staffIds = [
            ...new Map(
                records
                    .filter(r => r.staffId)
                    .map(r => [String(r.staffId), r.staffId])
            ).values()
        ];

        const staffDocs = staffIds.length
            ? await users
                .find(
                    { _id: { $in: staffIds } },
                    { projection: { name: 1, designation: 1, employmentType: 1 } }
                )
                .toArray()
            : [];

        const staffMap = new Map(staffDocs.map(u => [String(u._id), u]));

        return records.map(record => {
            const staff = staffMap.get(String(record.staffId));
            return {
                ...record,
                staffName: staff?.name || "Unknown staff",
                staffDesignation: staff?.designation || ""
            };
        });
    }

    // GET /staff-payments
    router.get("/", checkAuth, async (req, res) => {
        try {
            const currentUser = await users.findOne(
                { _id: new ObjectId(req.user.userId) },
                { projection: { role: 1 } }
            );

            if (!currentUser) {
                return res.status(404).json({ message: "User not found" });
            }

            let query = {};

            if (currentUser.role === "admin" || currentUser.role === "manager") {
                await markOverdueStaffPayments();
            } else if (currentUser.role === "team_member") {
                query = { staffId: currentUser._id };
            } else {
                return res.status(403).json({ message: "Unauthorized" });
            }

            const docs = await staffPayments
                .find(query)
                .sort({ dueDate: -1, createdAt: -1 })
                .toArray();

            const enriched = await enrichWithStaffDetails(docs);

            const totalPayablePaise = enriched.reduce(
                (sum, p) => sum + Math.round(Number(p.amount || 0) * 100),
                0
            );
            const totalPaidPaise = enriched
                .filter(p => p.status === "paid")
                .reduce((sum, p) => sum + Math.round(Number(p.amount || 0) * 100), 0);
            const totalPendingPaise = totalPayablePaise - totalPaidPaise;

            return res.json({
                count: enriched.length,
                summary: {
                    totalPayable: totalPayablePaise / 100,
                    totalPaid: totalPaidPaise / 100,
                    totalPending: totalPendingPaise / 100
                },
                payments: enriched
            });
        } catch (error) {
            console.error("GET /staff-payments error:", error);
            return res.status(500).json({ message: "Failed to load staff payments" });
        }
    });

    // POST /staff-payments
    router.post("/", checkAuth, checkrole("admin", "manager"), async (req, res) => {
        try {
            const {
                staffId,
                paymentType,
                amount,
                period,
                projectName,
                dueDate,
                status = "pending",
                paymentMethod = "",
                notes = ""
            } = req.body || {};

            if (!staffId || !ObjectId.isValid(staffId)) {
                return res.status(400).json({ message: "Valid staff member is required" });
            }

            if (!allowedPaymentTypes.includes(paymentType)) {
                return res.status(400).json({ message: "Invalid payment type" });
            }

            const numericAmount = Number(amount);
            if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
                return res.status(400).json({ message: "Amount must be greater than 0" });
            }

            if (paymentType === "monthly" && (typeof period !== "string" || !/^\d{4}-\d{2}$/.test(period))) {
                return res.status(400).json({ message: "Salary month is required (YYYY-MM)" });
            }

            if (paymentType === "project" && (typeof projectName !== "string" || !projectName.trim())) {
                return res.status(400).json({ message: "Project name is required" });
            }

            if (!isValidDateString(dueDate)) {
                return res.status(400).json({ message: "Due date must be in YYYY-MM-DD format" });
            }

            if (!allowedStatuses.includes(status)) {
                return res.status(400).json({ message: "Invalid payment status" });
            }

            if (!allowedMethods.includes(paymentMethod)) {
                return res.status(400).json({ message: "Invalid payment method" });
            }

            const staffObjectId = new ObjectId(staffId);
            const staffMember = await users.findOne({
                _id: staffObjectId,
                role: { $in: ["admin", "manager", "team_member"] }
            });

            if (!staffMember) {
                return res.status(404).json({ message: "Staff member not found" });
            }

            const parsedDueDate = new Date(`${dueDate}T00:00:00.000Z`);
            const normalizedStatus =
                status === "pending" && parsedDueDate < new Date(new Date().setUTCHours(0, 0, 0, 0))
                    ? "overdue"
                    : status;

            const newRecord = {
                staffId: staffObjectId,
                paymentType,
                amount: Math.round(numericAmount * 100) / 100,
                period: paymentType === "monthly" ? period : "",
                projectName: paymentType === "project" ? projectName.trim() : "",
                dueDate: parsedDueDate,
                status: normalizedStatus,
                paymentMethod: status === "paid" ? paymentMethod : "",
                paidAt: status === "paid" ? new Date() : null,
                notes: typeof notes === "string" ? notes.trim() : "",
                createdBy: new ObjectId(req.user.userId),
                createdAt: new Date(),
                updatedAt: new Date()
            };

            const result = await staffPayments.insertOne(newRecord);
            const [enriched] = await enrichWithStaffDetails([
                { _id: result.insertedId, ...newRecord }
            ]);

            logAudit(req, {
                action: "staff_payment.recorded",
                entityType: "staff_payment",
                entityId: result.insertedId,
                summary: `Recorded staff payment of ₹${newRecord.amount} for ${enriched.staffName}`
            });

            return res.status(201).json({
                message: "Staff payment recorded successfully",
                payment: enriched
            });
        } catch (error) {
            console.error("POST /staff-payments error:", error);
            return res.status(500).json({ message: "Failed to save staff payment" });
        }
    });

    // PATCH /staff-payments/:id
    router.patch("/:id", checkAuth, checkrole("admin", "manager"), async (req, res) => {
        try {
            const { id } = req.params;
            if (!ObjectId.isValid(id)) {
                return res.status(400).json({ message: "Invalid payment ID" });
            }

            const existing = await staffPayments.findOne({ _id: new ObjectId(id) });
            if (!existing) {
                return res.status(404).json({ message: "Staff payment not found" });
            }

            const {
                paymentType,
                amount,
                period,
                projectName,
                dueDate,
                status,
                paymentMethod,
                notes
            } = req.body || {};

            const updates = { updatedAt: new Date() };

            if (paymentType !== undefined) {
                if (!allowedPaymentTypes.includes(paymentType)) {
                    return res.status(400).json({ message: "Invalid payment type" });
                }
                updates.paymentType = paymentType;
            }

            if (amount !== undefined) {
                const numericAmount = Number(amount);
                if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
                    return res.status(400).json({ message: "Amount must be greater than 0" });
                }
                updates.amount = Math.round(numericAmount * 100) / 100;
            }

            if (period !== undefined) {
                if (typeof period !== "string" || (period && !/^\d{4}-\d{2}$/.test(period))) {
                    return res.status(400).json({ message: "Period must be YYYY-MM" });
                }
                updates.period = period;
            }

            if (projectName !== undefined) {
                if (typeof projectName !== "string") {
                    return res.status(400).json({ message: "Project name must be text" });
                }
                updates.projectName = projectName.trim();
            }

            if (dueDate !== undefined) {
                if (!isValidDateString(dueDate)) {
                    return res.status(400).json({ message: "Due date must be in YYYY-MM-DD format" });
                }
                updates.dueDate = new Date(`${dueDate}T00:00:00.000Z`);
            }

            if (status !== undefined) {
                if (!allowedStatuses.includes(status)) {
                    return res.status(400).json({ message: "Invalid payment status" });
                }
                updates.status = status;
                updates.paidAt = status === "paid" ? existing.paidAt || new Date() : null;
                if (status !== "paid") {
                    updates.paymentMethod = "";
                }
            }

            if (paymentMethod !== undefined) {
                if (!allowedMethods.includes(paymentMethod)) {
                    return res.status(400).json({ message: "Invalid payment method" });
                }
                updates.paymentMethod = paymentMethod;
            }

            if (notes !== undefined) {
                if (typeof notes !== "string") {
                    return res.status(400).json({ message: "Notes must be text" });
                }
                updates.notes = notes.trim();
            }

            const updated = await staffPayments.findOneAndUpdate(
                { _id: new ObjectId(id) },
                { $set: updates },
                { returnDocument: "after" }
            );

            const [enriched] = await enrichWithStaffDetails([updated]);

            return res.json({
                message: "Staff payment updated successfully",
                payment: enriched
            });
        } catch (error) {
            console.error("PATCH /staff-payments/:id error:", error);
            return res.status(500).json({ message: "Failed to update staff payment" });
        }
    });

    // DELETE /staff-payments/:id
    router.delete("/:id", checkAuth, checkrole("admin"), async (req, res) => {
        try {
            const { id } = req.params;
            if (!ObjectId.isValid(id)) {
                return res.status(400).json({ message: "Invalid payment ID" });
            }

            const result = await staffPayments.deleteOne({ _id: new ObjectId(id) });
            if (result.deletedCount === 0) {
                return res.status(404).json({ message: "Staff payment not found" });
            }

            logAudit(req, {
                action: "staff_payment.deleted",
                entityType: "staff_payment",
                entityId: id,
                summary: `Deleted staff payment ${id}`
            });

            return res.json({ message: "Staff payment deleted successfully" });
        } catch (error) {
            console.error("DELETE /staff-payments/:id error:", error);
            return res.status(500).json({ message: "Failed to delete staff payment" });
        }
    });

    return router;
}

module.exports = createStaffPaymentRoute;
