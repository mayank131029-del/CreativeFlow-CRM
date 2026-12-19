const { spawn } = require("child_process");
const path = require("path");

const ROOT = path.join(__dirname, "..");
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { MongoClient, ObjectId } = require("mongodb");
const bcrypt = require("bcrypt");

const PORT = process.env.TEST_PORT || "3098";
const BASE = `http://127.0.0.1:${PORT}`;
const TAG = `e2e_${Date.now()}`;

async function waitForServer(timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        try {
            const res = await fetch(`${BASE}/health`);
            if (res.ok) return true;
        } catch {}
        await new Promise(r => setTimeout(r, 350));
    }
    return false;
}

async function api(url, { method = "GET", token, body } = {}) {
    const isForm = body instanceof FormData;
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
    const res = await fetch(`${BASE}${url}`, {
        method,
        headers,
        body: body === undefined ? undefined : isForm ? body : JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data, headers: res.headers };
}

async function run() {
    const mongo = new MongoClient(process.env.MONGODB_URI);
    await mongo.connect();
    const db = mongo.db("creative_agency_crm");

    const created = {
        userIds: [],
        clientIds: [],
        projectIds: [],
        fileIds: [],
        commentIds: [],
        approvalIds: [],
        revisionIds: [],
        notificationIds: [],
        invoiceIds: [],
        paymentIds: [],
        staffPaymentIds: []
    };
    const testStart = new Date();
    const prevCounter = await db.collection("counters").findOne({ _id: "invoiceNumber" });

    const server = spawn(process.execPath, ["server.js"], {
        cwd: ROOT,
        env: { ...process.env, PORT, ALLOW_PUBLIC_REGISTER: "true" },
        stdio: ["ignore", "pipe", "pipe"]
    });
    let stderr = "";
    server.stderr.on("data", d => { stderr += d.toString(); });

    const results = [];
    const assert = (name, cond, detail = "") => {
        results.push({ name, ok: Boolean(cond) });
        console.log(`${cond ? "PASS" : "FAIL"} | ${name}${detail ? " — " + detail : ""}`);
    };

    try {
        const up = await waitForServer();
        if (!up) throw new Error(`Server failed to start: ${stderr}`);

        // Seed temp admin
        const pwHash = await bcrypt.hash("TestPass123!", 10);
        const adminEmail = `${TAG}_admin@example.com`;
        const adminIns = await db.collection("users").insertOne({
            name: `${TAG} Admin`, email: adminEmail, password: pwHash,
            role: "admin", skills: [], createdAt: new Date()
        });
        const adminId = adminIns.insertedId;
        created.userIds.push(adminId);

        // Mixed-case login + httpOnly cookie verification
        const adminLogin = await api("/login", {
            method: "POST",
            body: { email: `  ${adminEmail.toUpperCase()}  `, password: "TestPass123!" }
        });
        const adminCookie = adminLogin.headers.get("set-cookie") || "";
        assert("Admin login sets HttpOnly SameSite=Lax cookie", adminLogin.status === 200 && /HttpOnly/i.test(adminCookie) && /SameSite=Lax/i.test(adminCookie));
        const adminToken = adminLogin.data.token;

        // Public register
        const tmEmail = `${TAG}_tm@example.com`;
        const tmReg = await api("/register", {
            method: "POST",
            body: { name: `${TAG} Team`, email: tmEmail, password: "TestPass123!" }
        });
        assert("POST /register creates team_member", tmReg.status === 201);
        const tmId = new ObjectId(tmReg.data.userId);
        created.userIds.push(tmId);
        const tmToken = (await api("/login", { method: "POST", body: { email: tmEmail, password: "TestPass123!" } })).data.token;

        // Manager creation & privilege escalation guard
        const mgrEmail = `${TAG}_mgr@example.com`;
        const mgrCreate = await api("/users", {
            method: "POST", token: adminToken,
            body: {
                name: `${TAG} Manager`, email: mgrEmail, password: "TestPass123!",
                role: "manager", phone: "9999999999", designation: "PM",
                joiningDate: "2026-01-15", employmentType: "monthly",
                compensation: { amount: 50000, basis: "monthly" }, skills: ["pm"]
            }
        });
        const mgrId = new ObjectId(mgrCreate.data.userId);
        created.userIds.push(mgrId);
        const mgrToken = (await api("/login", { method: "POST", body: { email: mgrEmail, password: "TestPass123!" } })).data.token;
        const mgrDelAdmin = await api(`/users/${adminId}`, { method: "DELETE", token: mgrToken });
        assert("Manager blocked from deleting admin", mgrDelAdmin.status === 403);

        // Client & client portal user
        const clientRes = await api("/client", {
            method: "POST", token: adminToken,
            body: { name: `${TAG} Client`, company: `${TAG} Corp`, email: `${TAG}_c@example.com` }
        });
        const clientId = new ObjectId(clientRes.data.client._id);
        created.clientIds.push(clientId);
        assert("GET /client escapes regex metacharacters", (await api("/client?search=a(b[c+.*", { token: adminToken })).status === 200);

        const cuRes = await api("/users/client", {
            method: "POST", token: adminToken,
            body: { name: `${TAG} CU`, email: `${TAG}_cu@example.com`, password: "TestPass123!", clientId: String(clientId) }
        });
        const cuId = new ObjectId(cuRes.data.userId);
        created.userIds.push(cuId);
        const cuToken = (await api("/login", { method: "POST", body: { email: `${TAG}_cu@example.com`, password: "TestPass123!" } })).data.token;

        // Project & assignment dedup
        const projRes = await api("/projects", {
            method: "POST", token: mgrToken,
            body: { name: `${TAG} Project`, clientId: String(clientId), description: "Brief", status: "active" }
        });
        const projectId = new ObjectId(projRes.data.project._id);
        created.projectIds.push(projectId);
        const assignRes = await api(`/projects/${projectId}/assign`, {
            method: "PATCH", token: mgrToken,
            body: { assignedUsers: [String(tmId), String(tmId)] }
        });
        assert("Project assignment deduplicates IDs", assignRes.status === 200 && assignRes.data.project.assignedUsers.length === 1);
        assert("GET /projects/:id enriched", (await api(`/projects/${projectId}`, { token: cuToken })).data.clientName === `${TAG} Client`);

        // Real file upload + magic-byte spoofing rejection
        const fakePdf = new FormData();
        fakePdf.append("projectId", String(projectId));
        fakePdf.append("type", "document");
        fakePdf.append("file", new Blob(["<script>alert(1)</script>"], { type: "application/pdf" }), "fake.pdf");
        const badUpload = await api("/files/upload", { method: "POST", token: tmToken, body: fakePdf });
        assert("Magic-byte rejects spoofed PDF upload", badUpload.status === 400, `status=${badUpload.status}`);

        const validPdf = new FormData();
        validPdf.append("projectId", String(projectId));
        validPdf.append("name", "Uploaded Brief");
        validPdf.append("type", "document");
        validPdf.append("file", new Blob(["%PDF-1.4\n%E2E"], { type: "application/pdf" }), "brief.pdf");
        const goodUpload = await api("/files/upload", { method: "POST", token: tmToken, body: validPdf });
        assert("Real PDF upload succeeds", goodUpload.status === 201 && goodUpload.data.file.storage === "local", `status=${goodUpload.status}`);
        const fileId = new ObjectId(goodUpload.data.file._id);
        created.fileIds.push(fileId);
        assert("GET /files/:id works for team_member", (await api(`/files/${fileId}`, { token: tmToken })).status === 200);

        // Comments + approvals + auto-revisions + notifications
        const cRes = await api("/comments", { method: "POST", token: tmToken, body: { projectId: String(projectId), message: "Uploaded brief" } });
        created.commentIds.push(new ObjectId(cRes.data.comment._id));
        const aRes = await api("/approvals", { method: "POST", token: tmToken, body: { projectId: String(projectId), fileId: String(fileId), message: "Review please" } });
        const approvalId = new ObjectId(aRes.data.approval._id);
        created.approvalIds.push(approvalId);
        const rRes = await api(`/approvals/${approvalId}/review`, { method: "PATCH", token: cuToken, body: { status: "changes_requested", reviewComment: "Add timeline" } });
        assert("Approval change request creates revision", rRes.status === 200 && Boolean(rRes.data.revision?._id));
        const revId = new ObjectId(rRes.data.revision._id);
        created.revisionIds.push(revId);
        assert("Revision status updates to completed", (await api(`/revisions/${revId}`, { method: "PATCH", token: tmToken, body: { status: "completed" } })).status === 200);

        const tmNotifs = (await api("/notifications", { token: tmToken })).data.notifications || [];
        const revNotif = tmNotifs.find(n => String(n.relatedId) === String(revId));
        assert("Team member received auto revision notification", Boolean(revNotif));
        if (revNotif) created.notificationIds.push(new ObjectId(revNotif._id));

        // Invoice + GSTIN + paise precision payments
        const invRes = await api("/invoices", {
            method: "POST", token: adminToken,
            body: { clientId: String(clientId), projectId: String(projectId), amount: 100.3, dueDate: "2026-12-31", agencyGstin: "27AAPFU0939F1ZV", clientGstin: "27AAACP1234A1Z5" }
        });
        const invoiceId = new ObjectId(invRes.data.invoice._id);
        created.invoiceIds.push(invoiceId);
        await api(`/invoices/${invoiceId}`, { method: "PATCH", token: adminToken, body: { status: "sent" } });
        const p1 = await api("/payments", { method: "POST", token: adminToken, body: { invoiceId: String(invoiceId), amount: 0.1, paymentMethod: "upi" } });
        const p2 = await api("/payments", { method: "POST", token: adminToken, body: { invoiceId: String(invoiceId), amount: 0.2, paymentMethod: "upi" } });
        const p3 = await api("/payments", { method: "POST", token: adminToken, body: { invoiceId: String(invoiceId), amount: 100, paymentMethod: "bank_transfer" } });
        [p1, p2, p3].forEach(p => p.data.payment && created.paymentIds.push(new ObjectId(p.data.payment._id)));
        assert("Paise precision marks invoice paid", (await api(`/invoices/${invoiceId}`, { token: adminToken })).data.invoice.status === "paid");

        // Staff payments
        const spRes = await api("/staff-payments", {
            method: "POST", token: mgrToken,
            body: { staffId: String(tmId), paymentType: "monthly", amount: 25000, period: "2026-12", dueDate: "2026-12-30", status: "pending" }
        });
        const spId = new ObjectId(spRes.data.payment._id);
        created.staffPaymentIds.push(spId);
        assert("Staff payment created & scoped", (await api("/staff-payments", { token: tmToken })).data.payments.length === 1);

        // Delete uploaded file (verifies disk cleanup path too)
        const delFile = await api(`/files/${fileId}`, { method: "DELETE", token: adminToken });
        assert("Admin deletes uploaded file", delFile.status === 200);

        // Audit logs (admin-only & populated)
        const tmAudit = await api("/audit-logs", { token: tmToken });
        const adminAudit = await api("/audit-logs?limit=20", { token: adminToken });
        assert("Audit logs admin-only & populated", tmAudit.status === 403 && adminAudit.status === 200 && adminAudit.data.logs.length > 0, `count=${adminAudit.data?.logs?.length}`);

        const failed = results.filter(r => !r.ok);
        console.log(`\nE2E SUMMARY: ${results.length - failed.length}/${results.length} passed, ${failed.length} failed.`);
        if (failed.length) process.exitCode = 1;
    } finally {
        server.kill();
        const clean = async (col, ids) => {
            if (ids.length) await db.collection(col).deleteMany({ _id: { $in: ids } });
        };
        await clean("staff_payments", created.staffPaymentIds);
        await clean("payments", created.paymentIds);
        await clean("invoices", created.invoiceIds);
        await clean("notifications", created.notificationIds);
        await clean("revisions", created.revisionIds);
        await clean("approvals", created.approvalIds);
        await clean("comments", created.commentIds);
        await clean("files", created.fileIds);
        await clean("projects", created.projectIds);
        await clean("clients", created.clientIds);
        await clean("users", created.userIds);
        await db.collection("audit_logs").deleteMany({
            createdAt: { $gte: testStart },
            actorEmail: { $regex: `^${TAG}_` }
        });
        if (prevCounter) {
            await db.collection("counters").updateOne({ _id: "invoiceNumber" }, { $set: { sequence: prevCounter.sequence } });
        } else {
            await db.collection("counters").deleteOne({ _id: "invoiceNumber" });
        }
        await mongo.close();
        console.log("CLEANUP COMPLETE: all temporary e2e records removed.");
    }
}

run().catch(err => {
    console.error("E2E ERROR:", err);
    process.exit(1);
});
