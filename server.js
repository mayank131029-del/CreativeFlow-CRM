
require("dotenv").config();

const express = require("express");
const { MongoClient, ObjectId } = require("mongodb");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const path = require("path");
const cookieParser = require("cookie-parser");
const createRateLimiter = require("./middlewares/rateLimit");

const MONGODB_URI = process.env.MONGODB_URI;
const JWT_SECRET = process.env.JWT_SECRET;

if (!MONGODB_URI || !JWT_SECRET) {
    console.error("Missing required environment variables: MONGODB_URI and JWT_SECRET must be set.");
    process.exit(1);
}

const mongoclient = new MongoClient(MONGODB_URI);

const app = express();

// Security headers including strict CSP (no inline scripts)
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
    );
    next();
});

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: "Too many authentication attempts. Please try again shortly."
});

const registerLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 15,
    message: "Too many registration attempts. Please try again later."
});

const apiLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 600,
    message: "Rate limit exceeded. Please slow down."
});

let client, users, projects, tasks, files, comments;
let approvals, revisions, notifications, invoices, payments, counters;
let agencySettings, staffPayments, auditLogs;

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ROLE_DASHBOARDS = {
    admin: "/dashboard.html",
    manager: "/manager-dashboard.html",
    team_member: "/team-dashboard.html",
    client: "/client-dashboard.html"
};

// Route imports
const createclientroutes = require("./routes/clientRoutes");
const createprojectroute = require("./routes/projectRoutes");
const createtaskroute = require("./routes/tasksRoutes");
const createfileroute = require("./routes/fileRoutes");
const createcommentroute = require("./routes/commentRoutes");
const createapprovalroute = require("./routes/approvalRoutes");
const createrevisionroute = require("./routes/revisionRoutes");
const createnotificationroute = require("./routes/notificationRoutes");

const checkAuth = require("./middlewares/checkAuth");
const checkrole = require("./middlewares/checkrole");
const createAuditLogger = require("./utils/audit");

const createinvoicesroute = require("./routes/invoicesRoutes");
const createpaymentroute = require("./routes/paymentRoutes");
const createdashboardroute = require("./routes/dashboardRoutes");
const createusersroute = require("./routes/usersRoutes");
const createregisterroute = require("./routes/registerRoutes");
const createmeroute = require("./routes/meRoutes");
const createloginroute = require("./routes/loginRoutes");
const createAgencySettingsRoute = require("./routes/agencySettingsRoutes");
const createStaffPaymentRoute = require("./routes/staffPaymentRoutes");
const createAuditRoutes = require("./routes/auditRoutes");

function createPageGuard(usersCollection) {
    return function requirePageRole(...allowedRoles) {
        return async (req, res, next) => {
            try {
                const token = req.cookies && req.cookies.crmToken;

                if (!token) {
                    return res.redirect("/");
                }

                const decoded = jwt.verify(token, JWT_SECRET);

                if (!decoded?.userId || !ObjectId.isValid(decoded.userId)) {
                    res.clearCookie("crmToken", { path: "/" });
                    return res.redirect("/");
                }

                const user = await usersCollection.findOne(
                    { _id: new ObjectId(decoded.userId) },
                    { projection: { role: 1 } }
                );

                if (!user) {
                    res.clearCookie("crmToken", { path: "/" });
                    return res.redirect("/");
                }

                if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
                    return res.redirect(ROLE_DASHBOARDS[user.role] || "/");
                }

                return next();
            } catch {
                res.clearCookie("crmToken", { path: "/" });
                return res.redirect("/");
            }
        };
    };
}

async function connectDB() {
    try {
        await mongoclient.connect();

        const db = mongoclient.db("creative_agency_crm");

        // Database collections
        client = db.collection("clients");
        users = db.collection("users");
        projects = db.collection("projects");
        tasks = db.collection("tasks");
        files = db.collection("files");
        comments = db.collection("comments");
        approvals = db.collection("approvals");
        revisions = db.collection("revisions");
        notifications = db.collection("notifications");
        invoices = db.collection("invoices");
        payments = db.collection("payments");
        counters = db.collection("counters");
        agencySettings = db.collection("agency_settings");
        staffPayments = db.collection("staff_payments");
        auditLogs = db.collection("audit_logs");

        const safeCreateIndex = async (col, spec, opts = {}) => {
            try {
                await col.createIndex(spec, opts);
            } catch (indexError) {
                console.warn(`Index warning on ${col.collectionName}:`, indexError.message);
            }
        };

        await Promise.all([
            safeCreateIndex(client, { email: 1 }, { unique: true }),
            safeCreateIndex(users, { email: 1 }, { unique: true }),
            safeCreateIndex(invoices, { invoiceNumber: 1 }, { unique: true }),
            safeCreateIndex(projects, { clientId: 1 }),
            safeCreateIndex(projects, { assignedUsers: 1 }),
            safeCreateIndex(projects, { status: 1, createdAt: -1 }),
            safeCreateIndex(tasks, { projectId: 1 }),
            safeCreateIndex(tasks, { assignedTo: 1, status: 1 }),
            safeCreateIndex(tasks, { deadline: 1 }),
            safeCreateIndex(files, { projectId: 1, createdAt: -1 }),
            safeCreateIndex(comments, { projectId: 1, createdAt: 1 }),
            safeCreateIndex(approvals, { projectId: 1, status: 1 }),
            safeCreateIndex(revisions, { projectId: 1, status: 1 }),
            safeCreateIndex(notifications, { recipientId: 1, isRead: 1, createdAt: -1 }),
            safeCreateIndex(invoices, { clientId: 1 }),
            safeCreateIndex(invoices, { projectId: 1 }),
            safeCreateIndex(invoices, { status: 1, dueDate: 1 }),
            safeCreateIndex(payments, { invoiceId: 1 }),
            safeCreateIndex(payments, { clientId: 1 }),
            safeCreateIndex(staffPayments, { staffId: 1, status: 1, dueDate: -1 }),
            safeCreateIndex(auditLogs, { createdAt: -1 })
        ]);

        console.log("MongoDB connected");

        // Initialize helpers AFTER MongoDB collections exist
        const boundCheckrole = checkrole(users);
        const requirePageRole = createPageGuard(users);
        const logAudit = createAuditLogger(auditLogs);

        // Health check endpoint (for monitoring / uptime checks)
        app.get("/health", async (req, res) => {
            try {
                await db.command({ ping: 1 });
                return res.json({
                    status: "ok",
                    db: "connected",
                    uptimeSeconds: Math.round(process.uptime())
                });
            } catch {
                return res.status(503).json({ status: "error", db: "disconnected" });
            }
        });

        // ========================================
        // PROTECTED HTML PAGES
        // Must be registered before express.static()
        // ========================================

        const protectedPages = [
            { path: "/dashboard.html", roles: ["admin"] },
            { path: "/manager-dashboard.html", roles: ["manager"] },
            { path: "/team-dashboard.html", roles: ["team_member"] },
            { path: "/client-dashboard.html", roles: ["client"] },
            { path: "/clients.html", roles: ["admin", "manager"] },
            { path: "/projects.html", roles: ["admin", "manager", "team_member", "client"] },
            { path: "/project-details.html", roles: ["admin", "manager", "team_member", "client"] },
            { path: "/tasks.html", roles: ["admin", "manager", "team_member"] },
            { path: "/invoices.html", roles: ["admin", "manager", "client"] },
            { path: "/user-team.html", roles: ["admin", "manager"] },
            { path: "/agency-settings.html", roles: ["admin"] },
            { path: "/notifications.html", roles: ["admin", "manager", "team_member", "client"] }
        ];

        for (const page of protectedPages) {
            app.get(page.path, requirePageRole(...page.roles), (req, res) => {
                res.sendFile(path.join(__dirname, "public", page.path.slice(1)));
            });
        }

        // ========================================
        // API ROUTES
        // ========================================

        app.use(
            "/client",
            apiLimiter,
            createclientroutes(checkAuth, boundCheckrole, client, logAudit)
        );

        app.use(
            "/projects",
            apiLimiter,
            createprojectroute(
                checkAuth, boundCheckrole, client, users, projects, logAudit
            )
        );

        app.use(
            "/tasks",
            apiLimiter,
            createtaskroute(
                checkAuth, boundCheckrole, client,
                projects, tasks, users, notifications
            )
        );

        app.use(
            "/files",
            apiLimiter,
            createfileroute(
                checkAuth, boundCheckrole, projects, files, users, logAudit
            )
        );

        app.use(
            "/comments",
            apiLimiter,
            createcommentroute(
                checkAuth, boundCheckrole, users, projects, comments
            )
        );

        app.use(
            "/approvals",
            apiLimiter,
            createapprovalroute(
                checkAuth, projects, boundCheckrole,
                files, users, approvals, revisions, notifications
            )
        );

        app.use(
            "/revisions",
            apiLimiter,
            createrevisionroute(
                boundCheckrole, users, projects,
                checkAuth, approvals, revisions
            )
        );

        app.use(
            "/notifications",
            apiLimiter,
            createnotificationroute(
                checkAuth, boundCheckrole,
                users, projects, notifications
            )
        );

        app.use(
            "/invoices",
            apiLimiter,
            createinvoicesroute(
                client, invoices, users, checkAuth, boundCheckrole, projects, counters, payments, logAudit
            )
        );

        app.use(
            "/staff-payments",
            apiLimiter,
            createStaffPaymentRoute(
                checkAuth,
                boundCheckrole,
                staffPayments,
                users,
                logAudit
            )
        );

        app.use(
            "/agency-settings",
            apiLimiter,
            createAgencySettingsRoute(
                agencySettings,
                checkAuth,
                boundCheckrole,
                logAudit
            )
        );

        app.use(
            "/payments",
            apiLimiter,
            createpaymentroute(
                boundCheckrole, checkAuth, invoices, payments, users, logAudit
            )
        );

        app.use(
            "/audit-logs",
            apiLimiter,
            createAuditRoutes(checkAuth, boundCheckrole, auditLogs, users)
        );

        app.use(
            "/dashboard",
            apiLimiter,
            createdashboardroute(
                users, client, projects, tasks,
                approvals, revisions, notifications,
                checkAuth, boundCheckrole
            )
        );

        app.use(
            "/users",
            apiLimiter,
            createusersroute(
                checkAuth, client, boundCheckrole,
                users, emailPattern, bcrypt, logAudit
            )
        );

        app.use("/register", registerLimiter, createregisterroute(users, bcrypt));

        app.use("/me", apiLimiter, createmeroute(users, checkAuth));

        app.use(
            "/login",
            authLimiter,
            createloginroute(users, bcrypt, jwt, JWT_SECRET)
        );

        app.post("/logout", (req, res) => {
            res.clearCookie("crmToken", {
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                sameSite: "lax",
                path: "/"
            });
            return res.status(200).json({
                message: "Logged out successfully"
            });
        });

        // ========================================
        // STATIC FILES
        // Must come AFTER protected routes
        // ========================================

        app.use(express.static(path.join(__dirname, "public")));

        // 404 handler
        app.use((req, res) => {
            if (req.accepts("html") && !req.xhr) {
                return res.status(404).send("Page not found");
            }
            return res.status(404).json({ message: "Route not found" });
        });

        // Global error handler (handles malformed JSON, unexpected errors)
        app.use((err, req, res, next) => {
            if (err && err.type === "entity.parse.failed") {
                return res.status(400).json({ message: "Invalid JSON payload" });
            }
            console.error("Unhandled server error:", err);
            return res.status(500).json({ message: "Something went wrong" });
        });

        // Start server ONCE, after routes are registered
        const PORT = process.env.PORT || 3000;

        const server = app.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });

        const shutdown = signal => {
            console.log(`${signal} received. Closing server gracefully...`);
            server.close(async () => {
                await mongoclient.close();
                process.exit(0);
            });
            setTimeout(() => process.exit(1), 5000).unref();
        };

        process.on("SIGINT", () => shutdown("SIGINT"));
        process.on("SIGTERM", () => shutdown("SIGTERM"));

    } catch (error) {
        console.error("MongoDB connection failed:", error);
        process.exit(1);
    }
}

connectDB();
