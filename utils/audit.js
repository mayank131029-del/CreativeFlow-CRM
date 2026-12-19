const { ObjectId } = require("mongodb");

/**
 * Records sensitive actions in the audit_logs collection without blocking responses.
 */
function createAuditLogger(auditLogs) {
    return function logAudit(req, { action, entityType, entityId = null, summary = "", meta = {} }) {
        if (!auditLogs) return;

        const actorId =
            req.user?.userId && ObjectId.isValid(req.user.userId)
                ? new ObjectId(req.user.userId)
                : null;

        const doc = {
            actorId,
            actorEmail: req.user?.email || req.currentUser?.email || "",
            actorRole: req.user?.role || req.currentUser?.role || "",
            action,
            entityType,
            entityId: entityId ? String(entityId) : null,
            summary,
            meta,
            ip: req.ip || "",
            createdAt: new Date()
        };

        auditLogs.insertOne(doc).catch(err => {
            console.error("Audit log write failed:", err.message);
        });
    };
}

module.exports = createAuditLogger;
