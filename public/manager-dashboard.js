
const message = document.getElementById("dashboard-message");
const logoutButton = document.getElementById("logout-btn");
const sidebarNav = document.querySelector(".sidebar-nav");

loadDashboard();

logoutButton.addEventListener("click", async () => {
    try {
        await fetch("/logout", { method: "POST", credentials: "same-origin" });
    } catch {}
    sessionStorage.removeItem("crmToken");
    sessionStorage.removeItem("crmRole");
    window.location.replace("/");
});

async function loadDashboard() {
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
            throw new Error("Failed to load dashboard");
        }

        const data = await response.json();

        // Ensure only managers use this dashboard.
        if (data.role !== "manager") {
            const dashboards = {
                admin: "/dashboard.html",
                team_member: "/team-dashboard.html",
                client: "/client-dashboard.html"
            };

            if (dashboards[data.role]) {
                window.location.replace(dashboards[data.role]);
                return;
            }

            throw new Error("You are not authorized to access this dashboard.");
        }

        renderDashboard(data);
        message.textContent = "";

    } catch (error) {
        console.error("Dashboard error:", error);
        message.textContent = error.message;
    } finally {
        sidebarNav?.classList.remove("role-loading");
    }
}

function renderDashboard(data) {
    document.getElementById("welcome-message").textContent =
        "Manager Dashboard";

    document.getElementById("user-role").textContent =
        "Manager";

    document.getElementById("client-count").textContent =
        data.clients ?? 0;

    document.getElementById("project-count").textContent =
        data.projects ?? 0;

    document.getElementById("active-project-count").textContent =
        data.activeProjects ?? 0;

    document.getElementById("task-count").textContent =
        data.tasks ?? 0;

    document.getElementById("completed-task-count").textContent =
        data.completedTasks ?? 0;

    document.getElementById("pending-approval-count").textContent =
        data.pendingApprovals ?? 0;

    document.getElementById("pending-revision-count").textContent =
        data.pendingRevisions ?? 0;

    if (window.CRM) {
        window.CRM.renderSidebar("manager", "dashboard");
    }

    renderRecentProjects(data.recentProjects || []);
    renderUpcomingTasks(data.upcomingTasks || []);
}

function renderRecentProjects(projects) {
    const container = document.getElementById("recent-projects");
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
        status.textContent = `Status: ${project.status || "Unknown"}`;

        details.append(name, status);
        item.append(details);
        container.append(item);
    });
}

function renderUpcomingTasks(tasks) {
    const container = document.getElementById("upcoming-tasks");
    container.replaceChildren();

    if (!tasks.length) {
        container.textContent = "No upcoming tasks.";
        return;
    }

    tasks.forEach(task => {
        const item = document.createElement("div");
        item.className = "dashboard-list-item";

        const details = document.createElement("div");
        const name = document.createElement("h3");
        const deadline = document.createElement("p");

        name.textContent = task.title || task.name || "Untitled task";

        if (task.deadline) {
            const date = new Date(task.deadline);
            deadline.textContent = Number.isNaN(date.getTime())
                ? `Deadline: ${task.deadline}`
                : `Deadline: ${date.toLocaleDateString()}`;
        } else {
            deadline.textContent = "No deadline set";
        }

        details.append(name, deadline);
        item.append(details);
        container.append(item);
    });
}
