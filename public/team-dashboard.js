
const message = document.getElementById("dashboard-message");
const logoutButton = document.getElementById("logout-btn");

loadTeamDashboard();

logoutButton.addEventListener("click", async () => {
    try {
        await fetch("/logout", { method: "POST", credentials: "same-origin" });
    } catch {}
    sessionStorage.removeItem("crmToken");
    sessionStorage.removeItem("crmRole");
    window.location.replace("/");
});

async function loadTeamDashboard() {
    message.textContent = "Loading dashboard...";

    try {
        const response = await fetch("/dashboard", {
            credentials: "same-origin"
        });

        const data = await response.json();

        if (response.status === 401 || response.status === 403) {
            sessionStorage.removeItem("crmToken");
            sessionStorage.removeItem("crmRole");
            window.location.replace("/");
            return;
        }

        if (!response.ok) {
            throw new Error(data.message || "Failed to load dashboard.");
        }

        if (data.role !== "team_member") {
            const dashboards = {
                admin: "/dashboard.html",
                manager: "/manager-dashboard.html",
                client: "/client-dashboard.html"
            };

            window.location.replace(dashboards[data.role] || "/");
            return;
        }

        renderDashboard(data);
        message.textContent = "";

    } catch (error) {
        message.textContent = error.message;
        console.error("Dashboard error:", error);
    }
}


function renderDashboard(data) {
    document.getElementById("welcome-message").textContent =
        "My Dashboard";

    document.getElementById("user-role").textContent =
        "Team Member";

    document.getElementById("team-project-count").textContent =
        data.projects ?? 0;

    document.getElementById("team-task-count").textContent =
        data.tasks ?? 0;

    document.getElementById("team-pending-count").textContent =
        data.pendingTasks ?? 0;

    document.getElementById("team-completed-count").textContent =
        data.completedTasks ?? 0;

    document.getElementById("team-approval-count").textContent =
        data.pendingApprovals ?? 0;

    document.getElementById("team-revision-count").textContent =
        data.pendingRevisions ?? 0;

    document.getElementById("team-unread-count").textContent =
        data.unreadNotifications ?? 0;

    if (window.CRM) {
        window.CRM.renderSidebar("team_member", "dashboard");
    }

    renderRecentProjects(data.recentProjects);
    renderUpcomingTasks(data.upcomingTasks);
}


function renderRecentProjects(projects) {
    const container = document.getElementById("recent-projects");
    container.replaceChildren();

    if (!projects || projects.length === 0) {
        container.textContent = "No projects assigned yet.";
        container.classList.add("empty-state");
        return;
    }

    container.classList.remove("empty-state");

    projects.forEach(project => {
        const item = document.createElement("div");
        item.className = "record-item";

        const title = document.createElement("h3");
        const link = document.createElement("a");
        link.href = `/project-details.html?id=${encodeURIComponent(project._id)}`;
        link.className = "table-link";
        link.textContent = project.name || "Untitled project";
        title.appendChild(link);

        const details = document.createElement("p");
        details.textContent =
            `Status: ${formatStatus(project.status)}`;

        item.append(title, details);
        container.appendChild(item);
    });
}

function renderUpcomingTasks(tasks) {
    const container = document.getElementById("upcoming-tasks");
    container.replaceChildren();

    if (!tasks || tasks.length === 0) {
        container.textContent = "No upcoming tasks found.";
        container.classList.add("empty-state");
        return;
    }

    container.classList.remove("empty-state");

    tasks.forEach(task => {
        const item = document.createElement("div");
        item.className = "record-item";

        const title = document.createElement("h3");
        title.textContent = task.title || "Untitled task";

        const details = document.createElement("p");

        let deadlineText = "No deadline";

        if (task.deadline) {
            const deadline = new Date(task.deadline);

            deadlineText = Number.isNaN(deadline.getTime())
                ? "Invalid deadline"
                : deadline.toLocaleDateString();
        }

        details.textContent =
            `${deadlineText} · ${formatStatus(task.status)}`;

        item.append(title, details);
        container.appendChild(item);
    });
}

function formatStatus(status) {
    const statuses = {
        todo: "To Do",
        in_progress: "In Progress",
        review: "In Review",
        on_hold: "On Hold",
        completed: "Completed",
        active: "Active",
        pending: "Pending"
    };

    return statuses[status] || status || "Not specified";
}
