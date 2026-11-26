
require("dotenv").config();

const express = require("express");
const { MongoClient } = require("mongodb");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const path = require("path");
const cookieParser = require("cookie-parser");

const JWT_SECRET = process.env.JWT_SECRET;
const mongoclient = new MongoClient(process.env.MONGODB_URI);

const app = express();

app.use(express.json());
app.use(cookieParser());

let client, users, projects, tasks, files, comments;
let approvals, revisions, notifications, invoices, payments, counters;
let agencySettings

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

const createinvoicesroute = require("./routes/invoicesRoutes");
const createpaymentroute = require("./routes/paymentRoutes");
const createdashboardroute = require("./routes/dashboardRoutes");
const createusersroute = require("./routes/usersRoutes");
const createregisterroute = require("./routes/registerRoutes");
const createmeroute = require("./routes/meRoutes");
const createloginroute = require("./routes/loginRoutes");
const createAgencySettingsRoute = require("./routes/agencySettingsRoutes");

async function connectDB() {
    try {
        await mongoclient.connect();

        const db = mongoclient.db("creative_agency_crm");

        // Database collections
        client = db.collection("clients");

        await client.createIndex(
            { email: 1 },
            { unique: true }
        );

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
        counters = db.collection("counters")
        agencySettings = db.collection("agency_settings");

        console.log("MongoDB connected");

        // Initialize role middleware AFTER MongoDB collections exist
        const boundCheckrole = checkrole(users);

        // ========================================
        // PROTECTED DASHBOARD PAGES
        // These must be registered before express.static()
        // ========================================

        app.get(
            "/dashboard.html",
            checkAuth,
            boundCheckrole("admin"),
            (req, res) => {
                res.sendFile(
                    path.join(__dirname, "public", "dashboard.html")
                );
            }
        );

        app.get(
            "/manager-dashboard.html",
            checkAuth,
            boundCheckrole("manager"),
            (req, res) => {
                res.sendFile(
                    path.join(__dirname, "public", "manager-dashboard.html")
                );
            }
        );

        app.get(
            "/team-dashboard.html",
            checkAuth,
            boundCheckrole("team_member"),
            (req, res) => {
                res.sendFile(
                    path.join(__dirname, "public", "team-dashboard.html")
                );
            }
        );

        app.get(
            "/client-dashboard.html",
            checkAuth,
            boundCheckrole("client"),
            (req, res) => {
                res.sendFile(
                    path.join(__dirname, "public", "client-dashboard.html")
                );
            }
        );

        // ========================================
        // API ROUTES
        // ========================================

        app.use(
            "/client",
            createclientroutes(checkAuth, boundCheckrole, client)
        );

        app.use(
            "/projects",
            createprojectroute(
                checkAuth, boundCheckrole, client, users, projects
            )
        );

        app.use(
            "/tasks",
            createtaskroute(
                checkAuth, boundCheckrole, client,
                projects, tasks, users, notifications
            )
        );

        app.use(
            "/files",
            createfileroute(
                checkAuth, boundCheckrole, projects, files, users
            )
        );

        app.use(
            "/comments",
            createcommentroute(
                checkAuth, boundCheckrole, users, projects, comments
            )
        );

        app.use(
            "/approvals",
            createapprovalroute(
                checkAuth, projects, boundCheckrole,
                files, users, approvals
            )
        );

        app.use(
            "/revisions",
            createrevisionroute(
                boundCheckrole, users, projects,
                checkAuth, approvals, revisions
            )
        );

        app.use(
            "/notifications",
            createnotificationroute(
                checkAuth, boundCheckrole,
                users, projects, notifications
            )
        );

        app.use(
            "/invoices",
            createinvoicesroute(
                client, invoices, users, checkAuth, boundCheckrole, projects, counters
            )
        );

        app.use(
            "/agency-settings",
            createAgencySettingsRoute(
                agencySettings,
                checkAuth,
                boundCheckrole
            )
        );

        app.use(
            "/payments",
            createpaymentroute(
                boundCheckrole, checkAuth, invoices, payments, users
            )
        );

        app.use(
            "/dashboard",
            createdashboardroute(
                users, client, projects, tasks,
                approvals, revisions, notifications,
                checkAuth, boundCheckrole
            )
        );

        app.use(
            "/users",
            createusersroute(
                checkAuth, client, boundCheckrole,
                users, emailPattern, bcrypt
            )
        );

        app.use("/register", createregisterroute(users, bcrypt));

        app.use("/me", createmeroute(users, checkAuth));

        app.use(
            "/login",
            createloginroute(users, bcrypt, jwt, JWT_SECRET)
        );

        // ========================================
        // STATIC FILES
        // Must come AFTER protected dashboard routes
        // ========================================

        app.use(express.static(path.join(__dirname, "public")));

        // Start server ONCE, after routes are registered

        const PORT = process.env.PORT || 3000;

        app.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });


    } catch (error) {
        console.error("MongoDB connection failed:", error);
        process.exit(1);
    }
}

connectDB();
