
const message = document.getElementById("dashboard-message");
const logoutButton = document.getElementById("logout-btn");
const sidebarNav = document.querySelector(".sidebar-nav");

loadClientDashboard();

logoutButton.addEventListener("click", async () => {
    try {
        await fetch("/logout", { method: "POST", credentials: "same-origin" });
    } catch {}
    sessionStorage.removeItem("crmToken");
    sessionStorage.removeItem("crmRole");
    window.location.replace("/");
});

async function loadClientDashboard() {
    message.textContent = "Loading dashboard...";

    try {
        const response = await fetch("/dashboard", {
            credentials: "same-origin"
        });

        if (response.status === 401) {
            sessionStorage.removeItem("crmToken");
            window.location.replace("/");
            return;
        }

        if (!response.ok) {
            throw new Error("Failed to load dashboard.");
        }

        const data = await response.json();

        // Redirect users who opened the wrong dashboard.
        if (data.role !== "client") {
            const dashboards = {
                admin: "/dashboard.html",
                manager: "/manager-dashboard.html",
                team_member: "/team-dashboard.html"
            };

            if (dashboards[data.role]) {
                window.location.replace(dashboards[data.role]);
                return;
            }

            throw new Error("You are not authorized to access this dashboard.");
        }

        renderClientDashboard(data);
        await loadClientNotifications();

        message.textContent = "";

    } catch (error) {
        console.error("Client dashboard error:", error);
        message.textContent = error.message;
    } finally {
        sidebarNav?.classList.remove("role-loading");
    }
}

function renderClientDashboard(data) {
    document.getElementById("welcome-message").textContent =
        "Client Dashboard";

    document.getElementById("user-role").textContent = "Client";

    document.getElementById("client-project-count").textContent =
        data.projects ?? 0;

    document.getElementById("client-active-count").textContent =
        data.activeProjects ?? 0;

    document.getElementById("client-approval-count").textContent =
        data.pendingApprovals ?? 0;

    document.getElementById("client-revision-count").textContent =
        data.pendingRevisions ?? 0;

    if (window.CRM) {
        window.CRM.renderSidebar("client", "dashboard");
    }

    renderClientProjects(data.recentProjects || []);
}

function renderClientProjects(projects) {
    const container = document.getElementById("client-recent-projects");
    container.replaceChildren();

    if (!projects.length) {
        container.textContent = "No projects found.";
        return;
    }

    projects.forEach(project => {
        const item = document.createElement("div");
        item.className = "dashboard-list-item";

        const details = document.createElement("div");
        const name = document.createElement("h3");
        const status = document.createElement("p");

        const link = document.createElement("a");
        link.href = `/project-details.html?id=${encodeURIComponent(project._id)}`;
        link.className = "table-link";
        link.textContent = project.name || "Untitled project";
        name.appendChild(link);
        status.textContent =
            `Status: ${formatStatus(project.status)}`;

        details.append(name, status);
        item.append(details);
        container.append(item);
    });
}

async function loadClientNotifications() {
    const container = document.getElementById(
        "client-dashboard-notifications"
    );

    try {
        const response = await fetch("/notifications", {
            credentials: "same-origin"
        });

        if (!response.ok) {
            throw new Error("Could not load notifications.");
        }

        const result = await response.json();

        // Support either a direct array or an object containing notifications.
        const notifications = Array.isArray(result)
            ? result
            : result.notifications || [];

        renderClientNotifications(notifications);

    } catch (error) {
        console.error("Notification loading error:", error);
        container.textContent = "Unable to load notifications.";
    }
}

function renderClientNotifications(notifications) {
    const container = document.getElementById(
        "client-dashboard-notifications"
    );

    container.replaceChildren();

    if (!notifications.length) {
        container.textContent = "No notifications yet.";
        return;
    }

    // Show the latest five notifications.
    notifications.slice(0, 5).forEach(notification => {
        const item = document.createElement("div");
        item.className = "dashboard-list-item";

        const details = document.createElement("div");
        const title = document.createElement("h3");
        const description = document.createElement("p");

        title.textContent =
            notification.title || "Notification";

        description.textContent =
            notification.message ||
            notification.text ||
            "You have a new update.";

        details.append(title, description);
        item.append(details);
        container.append(item);
    });
}

function formatStatus(status) {
    if (!status) {
        return "Unknown";
    }

    return status
        .replaceAll("_", " ")
        .replace(/\b\w/g, character => character.toUpperCase());
}
