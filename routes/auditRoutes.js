const express = require("express");

function createAuditRoutes(checkAuth, checkrole, auditLogs, users) {
    const router = express.Router();

    router.get("/", checkAuth, checkrole("admin"), async (req, res) => {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
            const skip = (page - 1) * limit;

            const query = {};
            if (typeof req.query.entityType === "string" && req.query.entityType.trim()) {
                query.entityType = req.query.entityType.trim();
            }

            const [total, logs] = await Promise.all([
                auditLogs.countDocuments(query),
                auditLogs.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray()
            ]);

            const actorIds = [
                ...new Map(
                    logs.filter(l => l.actorId).map(l => [String(l.actorId), l.actorId])
                ).values()
            ];
            const actors = actorIds.length
                ? await users.find({ _id: { $in: actorIds } }, { projection: { name: 1 } }).toArray()
                : [];
            const actorMap = new Map(actors.map(u => [String(u._id), u.name]));

            const enriched = logs.map(l => ({
                ...l,
                actorName: actorMap.get(String(l.actorId)) || l.actorEmail || "System"
            }));

            return res.json({
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
                logs: enriched
            });
        } catch (error) {
            console.error("GET /audit-logs error:", error);
            return res.status(500).json({ message: "Failed to load audit logs" });
        }
    });

    return router;
}

module.exports = createAuditRoutes;
