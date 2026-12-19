(function () {
    const ROLE_DASHBOARDS = {
        admin: "/dashboard.html",
        manager: "/manager-dashboard.html",
        team_member: "/team-dashboard.html",
        client: "/client-dashboard.html"
    };

    const ROLE_LABELS = {
        admin: "Admin",
        manager: "Manager",
        team_member: "Team Member",
        client: "Client"
    };

    function getRole() {
        return sessionStorage.getItem("crmRole") || "";
    }

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, ch => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[ch]);
    }

    function formatCurrency(amount) {
        return Number(amount || 0).toLocaleString("en-IN", {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 2
        });
    }

    function formatDate(date) {
        if (!date) return "—";
        const d = new Date(date);
        if (Number.isNaN(d.getTime())) return "—";
        return d.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric"
        });
    }

    function formatDateTime(date) {
        if (!date) return "—";
        const d = new Date(date);
        if (Number.isNaN(d.getTime())) return "—";
        return d.toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    function formatStatus(status) {
        if (!status) return "Unknown";
        return String(status)
            .replaceAll("_", " ")
            .replace(/\b\w/g, c => c.toUpperCase());
    }

    // ---------- TOASTS ----------
    function ensureToastContainer() {
        let container = document.getElementById("crm-toast-container");
        if (!container) {
            container = document.createElement("div");
            container.id = "crm-toast-container";
            container.className = "crm-toast-container";
            container.setAttribute("aria-live", "polite");
            document.body.appendChild(container);
        }
        return container;
    }

    function showToast(message, type = "info") {
        const container = ensureToastContainer();
        const toast = document.createElement("div");
        toast.className = `crm-toast crm-toast-${type}`;
        toast.textContent = message;
        container.appendChild(toast);

        requestAnimationFrame(() => toast.classList.add("show"));

        setTimeout(() => {
            toast.classList.remove("show");
            setTimeout(() => toast.remove(), 260);
        }, 3400);
    }

    // ---------- CUSTOM CONFIRM / PROMPT MODALS ----------
    function confirmDialog({
        title = "Please confirm",
        message = "Are you sure you want to continue?",
        confirmText = "Confirm",
        cancelText = "Cancel",
        danger = true
    } = {}) {
        return new Promise(resolve => {
            const backdrop = document.createElement("div");
            backdrop.className = "crm-dialog-backdrop";
            backdrop.innerHTML = `
                <div class="crm-dialog" role="alertdialog" aria-modal="true">
                    <h3>${escapeHTML(title)}</h3>
                    <p>${escapeHTML(message)}</p>
                    <div class="crm-dialog-actions">
                        <button type="button" class="btn-sm btn-outline" data-dialog-cancel>${escapeHTML(cancelText)}</button>
                        <button type="button" class="btn-sm ${danger ? "btn-danger-solid" : "btn-primary-sm"}" data-dialog-ok>${escapeHTML(confirmText)}</button>
                    </div>
                </div>
            `;

            const close = result => {
                document.removeEventListener("keydown", onKey);
                backdrop.remove();
                resolve(result);
            };
            const onKey = e => { if (e.key === "Escape") close(false); };

            backdrop.addEventListener("click", e => {
                if (e.target === backdrop) close(false);
            });
            backdrop.querySelector("[data-dialog-cancel]").addEventListener("click", () => close(false));
            backdrop.querySelector("[data-dialog-ok]").addEventListener("click", () => close(true));
            document.addEventListener("keydown", onKey);
            document.body.appendChild(backdrop);
            backdrop.querySelector("[data-dialog-ok]").focus();
        });
    }

    function promptDialog({
        title = "Edit",
        label = "Value",
        value = "",
        placeholder = "",
        confirmText = "Save"
    } = {}) {
        return new Promise(resolve => {
            const backdrop = document.createElement("div");
            backdrop.className = "crm-dialog-backdrop";
            backdrop.innerHTML = `
                <form class="crm-dialog" role="dialog" aria-modal="true">
                    <h3>${escapeHTML(title)}</h3>
                    <label>${escapeHTML(label)}</label>
                    <textarea rows="3" placeholder="${escapeHTML(placeholder)}" required>${escapeHTML(value)}</textarea>
                    <div class="crm-dialog-actions">
                        <button type="button" class="btn-sm btn-outline" data-dialog-cancel>Cancel</button>
                        <button type="submit" class="btn-sm btn-primary-sm">${escapeHTML(confirmText)}</button>
                    </div>
                </form>
            `;

            const textarea = backdrop.querySelector("textarea");
            const close = result => {
                document.removeEventListener("keydown", onKey);
                backdrop.remove();
                resolve(result);
            };
            const onKey = e => { if (e.key === "Escape") close(null); };

            backdrop.addEventListener("click", e => {
                if (e.target === backdrop) close(null);
            });
            backdrop.querySelector("[data-dialog-cancel]").addEventListener("click", () => close(null));
            backdrop.querySelector("form").addEventListener("submit", e => {
                e.preventDefault();
                close(textarea.value.trim());
            });
            document.addEventListener("keydown", onKey);
            document.body.appendChild(backdrop);
            textarea.focus();
        });
    }

    // ---------- AUTH & API (pure httpOnly cookie) ----------
    async function logout() {
        try {
            await fetch("/logout", { method: "POST", credentials: "same-origin" });
        } catch {
            // Proceed clearing UI state regardless
        }
        sessionStorage.removeItem("crmToken");
        sessionStorage.removeItem("crmRole");
        window.location.replace("/");
    }

    async function apiRequest(url, options = {}) {
        const isFormData = options.body instanceof FormData;
        const headers = {
            ...(options.body && !isFormData ? { "Content-Type": "application/json" } : {}),
            ...options.headers
        };

        const response = await fetch(url, {
            ...options,
            credentials: "same-origin",
            headers
        });

        if (response.status === 401) {
            sessionStorage.removeItem("crmToken");
            sessionStorage.removeItem("crmRole");
            window.location.replace("/");
            throw new Error("Session expired. Please sign in again.");
        }

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(data.message || "Something went wrong.");
        }

        return data;
    }

    // ---------- SIDEBAR ----------
    function getNavItems(role) {
        const dashboardHref = ROLE_DASHBOARDS[role] || "/dashboard.html";
        const isClient = role === "client";
        const isTeam = role === "team_member";
        const isAdmin = role === "admin";
        const isAdminOrManager = role === "admin" || role === "manager";

        const workspace = [
            { href: dashboardHref, icon: "/assets/dashboard.png", label: "Dashboard", key: "dashboard" }
        ];

        if (isAdminOrManager) {
            workspace.push({ href: "/clients.html", icon: "/assets/client.png", label: "Clients", key: "clients" });
        }

        workspace.push({
            href: "/projects.html",
            icon: "/assets/project.png",
            label: isClient || isTeam ? "My Projects" : "Projects",
            key: "projects"
        });

        if (!isClient) {
            workspace.push({
                href: "/tasks.html",
                icon: "/assets/task.png",
                label: isTeam ? "My Tasks" : "Tasks",
                key: "tasks"
            });
        }

        workspace.push({
            href: "/notifications.html",
            icon: "/assets/notification.png",
            label: "Notifications",
            key: "notifications"
        });

        const business = [];
        if (isAdminOrManager || isClient) {
            business.push({
                href: "/invoices.html",
                icon: "/assets/invoice.png",
                label: isClient ? "My Invoices" : "Invoices & Payments",
                key: "invoices"
            });
        }
        if (isAdminOrManager) {
            business.push({
                href: "/user-team.html",
                icon: "/assets/team.png",
                label: "Team & Users",
                key: "team"
            });
        }
        if (isAdmin) {
            business.push({
                href: "/agency-settings.html",
                icon: "/assets/profile.png",
                label: "Agency & Audit",
                key: "profile"
            });
        }

        return { workspace, business };
    }

    function renderSidebar(role, activeKey = "") {
        const sidebar = document.querySelector("aside.sidebar");
        if (!sidebar) return;

        const currentPath = window.location.pathname;
        const resolvedActive = activeKey || (
            currentPath.includes("dashboard") ? "dashboard" :
            currentPath.includes("clients") ? "clients" :
            currentPath.includes("project") ? "projects" :
            currentPath.includes("tasks") ? "tasks" :
            currentPath.includes("notifications") ? "notifications" :
            currentPath.includes("invoices") ? "invoices" :
            currentPath.includes("user-team") ? "team" :
            currentPath.includes("agency-settings") ? "profile" : ""
        );

        const { workspace, business } = getNavItems(role);

        const renderLink = item => `
            <a href="${escapeHTML(item.href)}" class="nav-item${resolvedActive === item.key ? " active" : ""}">
                <img class="nav-icon" src="${escapeHTML(item.icon)}" alt="">
                <span>${escapeHTML(item.label)}</span>
            </a>
        `;

        sidebar.innerHTML = `
            <div class="brand">
                <div class="brand-mark">C</div>
                <div>
                    <h2>CREATIVE<span>FLOW</span></h2>
                    <p>AGENCY WORKSPACE</p>
                </div>
            </div>

            <nav class="sidebar-nav" aria-label="Main navigation">
                <div class="sidebar-label">WORKSPACE</div>
                ${workspace.map(renderLink).join("")}
                ${business.length ? `
                    <div class="sidebar-label secondary-label">BUSINESS</div>
                    ${business.map(renderLink).join("")}
                ` : ""}
            </nav>

            <div class="sidebar-bottom">
                <div class="online-dot"></div>
                <div>
                    <p>${escapeHTML(ROLE_LABELS[role] || "Workspace")}</p>
                    <span>CRM connected</span>
                </div>
            </div>
        `;
    }

    function bindLogoutButton() {
        const btn = document.getElementById("logout-btn");
        if (btn && !btn.dataset.crmLogoutBound) {
            btn.dataset.crmLogoutBound = "1";
            btn.addEventListener("click", logout);
        }
    }

    async function loadCurrentUser() {
        const data = await apiRequest("/me");
        const user = data.user || data;
        if (user?.role) {
            sessionStorage.setItem("crmRole", user.role);
        }
        return user;
    }

    async function initShell(options = {}) {
        bindLogoutButton();
        const cachedRole = getRole();
        if (cachedRole) {
            renderSidebar(cachedRole, options.active);
        }
        const user = await loadCurrentUser();
        renderSidebar(user.role, options.active);
        return user;
    }

    window.CRM = {
        ROLE_DASHBOARDS,
        ROLE_LABELS,
        getRole,
        escapeHTML,
        formatCurrency,
        formatDate,
        formatDateTime,
        formatStatus,
        showToast,
        confirmDialog,
        promptDialog,
        logout,
        apiRequest,
        renderSidebar,
        loadCurrentUser,
        initShell
    };
})();
