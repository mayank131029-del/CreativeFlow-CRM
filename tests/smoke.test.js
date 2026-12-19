const { spawn } = require("child_process");
const path = require("path");

const PORT = process.env.TEST_PORT || "3099";
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = path.join(__dirname, "..");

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

async function run() {
    const server = spawn(process.execPath, ["server.js"], {
        cwd: ROOT,
        env: { ...process.env, PORT },
        stdio: ["ignore", "pipe", "pipe"]
    });

    let stderr = "";
    server.stderr.on("data", d => { stderr += d.toString(); });

    const results = [];
    const check = (name, ok, detail = "") => {
        results.push({ name, ok });
        console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " — " + detail : ""}`);
    };

    try {
        const up = await waitForServer();
        if (!up) throw new Error(`Server failed to start on ${PORT}: ${stderr}`);

        // Health endpoint
        const health = await fetch(`${BASE}/health`);
        const healthJson = await health.json();
        check("GET /health reports db connected", health.status === 200 && healthJson.db === "connected");

        // Security headers & strict CSP
        const home = await fetch(`${BASE}/`);
        check("GET / returns 200", home.status === 200);
        check("Header X-Content-Type-Options", home.headers.get("x-content-type-options") === "nosniff");
        check("Header X-Frame-Options", home.headers.get("x-frame-options") === "DENY");
        check("Header Referrer-Policy", home.headers.get("referrer-policy") === "same-origin");
        check("Header CSP script-src 'self'", (home.headers.get("content-security-policy") || "").includes("script-src 'self'"));

        // Public assets
        for (const p of [
            "/register.html", "/layout.js", "/style.css", "/app.js",
            "/invoices.js", "/project-details.js", "/team.js", "/register.js"
        ]) {
            const r = await fetch(`${BASE}${p}`);
            check(`GET ${p}`, r.status === 200, `status=${r.status}`);
        }

        // Protected HTML pages redirect unauthenticated users to /
        for (const p of [
            "/dashboard.html", "/manager-dashboard.html", "/team-dashboard.html",
            "/client-dashboard.html", "/clients.html", "/projects.html",
            "/project-details.html", "/tasks.html", "/invoices.html",
            "/user-team.html", "/agency-settings.html", "/notifications.html"
        ]) {
            const r = await fetch(`${BASE}${p}`, { redirect: "manual" });
            check(`Protected ${p} redirects`, r.status === 302 && r.headers.get("location") === "/");
        }

        // Protected API endpoints return 401
        for (const p of [
            "/me", "/dashboard", "/client", "/projects", "/projects/507f1f77bcf86cd799439011",
            "/tasks", "/files", "/comments?projectId=507f1f77bcf86cd799439011",
            "/approvals", "/revisions", "/notifications", "/invoices",
            "/payments", "/staff-payments", "/audit-logs", "/users",
            "/users/team", "/users/clients", "/agency-settings"
        ]) {
            const r = await fetch(`${BASE}${p}`);
            check(`Auth required ${p}`, r.status === 401, `status=${r.status}`);
        }

        // Rate-limit headers present on API & auth
        const rl = await fetch(`${BASE}/me`);
        check("Rate-limit headers present", Boolean(rl.headers.get("x-ratelimit-limit")));

        // Logout clears cookie
        const logoutRes = await fetch(`${BASE}/logout`, { method: "POST" });
        check("POST /logout clears crmToken cookie", logoutRes.status === 200 && (logoutRes.headers.get("set-cookie") || "").includes("crmToken="));

        // Validation & error handling
        const badJson = await fetch(`${BASE}/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{broken"
        });
        check("Malformed JSON returns 400", badJson.status === 400);

        const badLogin = await fetch(`${BASE}/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "nobody-smoke@example.com", password: "wrong" })
        });
        check("Invalid login returns 401", badLogin.status === 401);

        const badReg = await fetch(`${BASE}/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "Test", email: "bad@example.com", password: "123" })
        });
        check("Short register password returns 400", badReg.status === 400);

        const notFound = await fetch(`${BASE}/definitely-missing`, { headers: { Accept: "application/json" } });
        check("Unknown route returns 404", notFound.status === 404);

        const failed = results.filter(r => !r.ok);
        console.log(`\nSMOKE SUMMARY: ${results.length - failed.length}/${results.length} passed, ${failed.length} failed.`);
        if (failed.length) process.exitCode = 1;
    } finally {
        server.kill();
    }
}

run().catch(err => {
    console.error("SMOKE TEST FAILED:", err.message);
    process.exit(1);
});
