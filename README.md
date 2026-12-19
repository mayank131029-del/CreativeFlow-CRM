# CreativeFlow CRM

A full-stack Creative Agency CRM built with **Node.js**, **Express 5**, **MongoDB**, and **vanilla HTML/CSS/JS** — featuring role-based access control, a unified Project Workspace, client approvals & auto-revisions, GSTIN-ready invoicing with printable PDF export, client & staff payment tracking, real file uploads, audit logs, and Gmail notifications.

---

## Features

- **4 Role-Based Dashboards:** `admin`, `manager`, `team_member`, and `client` with server-enforced access control on both API endpoints and HTML pages.
- **Clients & Client Portal Users:** Searchable/paginated client directory plus dedicated client portal logins (`POST /users/client`) so clients see only their own projects, deliverables, approvals, and invoices.
- **Projects & Unified Project Workspace (`/project-details.html?id=...`):**
  - **Overview:** Brief, status pill, timeline, and assigned team chips.
  - **Files:** Real multipart file uploads (`POST /files/upload`, up to 10 MB with magic-byte verification) *or* external links (`POST /files`).
  - **Comments:** Project discussion thread with inline edit/delete modals.
  - **Approvals:** Request client sign-off on any file; clients can approve or request changes directly.
  - **Revisions:** Automatically created when a client requests changes, notifying assigned team members.
- **Tasks:** Priority/status filtering, search, inline status updates, overdue highlighting, notifications, and non-blocking email alerts.
- **Invoices & Payments (`/invoices.html`):**
  - Atomic sequential numbering (`INV-0001`, ...), GSTIN validation & persistence (auto-prefilled from Agency Settings).
  - Printable PDF invoice export with agency logo, billing details, GSTIN, and paid/remaining balance.
  - Client payment tracking in integer paise (prevents floating-point rounding bugs) with automatic `paid`/`sent`/`overdue` transitions.
  - Full **Staff Payments** ledger for monthly salaries and freelance/project payouts.
- **Team, Roles & Security Audit Log:** Role promotion/demotion, client login management, agency branding setup, and an admin-only **Audit Log** tab tracking sensitive actions.
- **Hardened UX:** Pure `httpOnly` cookie authentication in the browser, custom dark-theme confirm/prompt dialogs, toast notifications, and a unified role-aware sidebar (`public/layout.js`).

---

## Security Controls

- `bcrypt` password hashing + expiring JWTs (`24h`) stored in `httpOnly`, `SameSite=lax` cookies (`secure` in production).
- Strict `Content-Security-Policy` (`script-src 'self'`, zero inline JS), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`.
- Sliding-window IP rate limiting on `/login`, `/register`, and general API routes (`middlewares/rateLimit.js`).
- Real magic-byte signature validation on uploaded logos and project deliverables (`utils/fileSignature.js`).
- Regex escaping for search queries (`utils/clientQuery.js`) and `escapeHTML` across dynamic DOM rendering.
- Optional public registration toggle (`ALLOW_PUBLIC_REGISTER`) and invite code (`REGISTER_INVITE_CODE`).
- Admin-only security audit log (`GET /audit-logs`) recording user/role changes, deletions, payments, uploads, and settings edits.
- MongoDB unique & query indexes created automatically at startup, plus `/health` check and graceful `SIGINT`/`SIGTERM` shutdown.

---

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   Copy `.env.example` to `.env` and fill in your values:
   ```env
   MONGODB_URI=mongodb://127.0.0.1:27017/creative_agency_crm
   JWT_SECRET=replace-with-a-long-random-secret
   EMAIL_USER=your-email@gmail.com
   EMAIL_APP_PASSWORD=your-gmail-app-password
   PORT=3000
   NODE_ENV=development
   ALLOW_PUBLIC_REGISTER=true
   REGISTER_INVITE_CODE=
   ```

3. **Run the server:**
   ```bash
   npm start
   ```
   Open `http://localhost:3000`. Health check: `http://localhost:3000/health`.

---

## Role Matrix

| Area | Admin | Manager | Team Member | Client |
| :--- | :---: | :---: | :---: | :---: |
| Clients | Full | View / Edit | — | — |
| Projects | Full | Create / Edit / Assign | Assigned only | Own only |
| Tasks | Full | Create / Edit / Assign | Update status (own) | — |
| Files / Comments / Approvals / Revisions | Full | Full | Assigned projects | Review approvals & comment (own) |
| Invoices & Client Payments | Full | Create / Edit / Record | — | View own |
| Staff Payments | Full | Create / Mark Paid | View own | — |
| Team & Client Logins | Full (+ roles) | View / Edit staff | — | — |
| Agency Profile & Audit Log | Full | — | — | — |

---

## Automated Tests

```bash
# Smoke tests (health, CSP/headers, auth guards, redirects, error handling)
npm run test:smoke

# Full authenticated end-to-end API suite (uses temp records & cleans up automatically)
npm run test:e2e

# Run both
npm test
```

> Note: On Windows PowerShell, run `npm run test:smoke; npm run test:e2e` if `&&` isn't available in your shell.

---

## Project Structure

```text
server.js                 # Express app, CSP, rate limiters, indexes, health, shutdown
middlewares/
  checkAuth.js            # JWT verification (Bearer or httpOnly cookie)
  checkrole.js            # DB-backed role guard (attaches req.user.role)
  rateLimit.js            # Zero-dependency IP rate limiter
routes/                   # REST route factories (clients, projects, tasks, files,
                          # comments, approvals, revisions, notifications, invoices,
                          # payments, staff-payments, users, agency-settings, audit-logs)
utils/                    # audit logger, email, fileSignature, clientQuery, pagination, sorting
public/                   # HTML pages, layout.js (shared shell/dialogs/toasts), CSS, assets
tests/                    # smoke.test.js and e2e.test.js
```
