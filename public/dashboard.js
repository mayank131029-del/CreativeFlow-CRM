
const message = document.getElementById("dashboard-message");
const logoutButton = document.getElementById("logout-btn");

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
            method: "GET",
            credentials: "same-origin"
        });

        const data = await response.json();

        if (response.status === 401 || response.status === 403) {
            sessionStorage.removeItem("crmToken");
            window.location.replace("/");
            return;
        }

        if (!response.ok) {
            throw new Error(data.message || "Failed to load dashboard.");
        }

        renderDashboard(data);
        message.textContent = "";

    } catch (error) {
        message.textContent = error.message;
    }
}


function renderDashboard(data) {
    const role = data.role;

    const roleNames = {
        admin: "Admin",
        manager: "Manager",
        team_member: "Team Member",
        client: "Client"
    };

    document.getElementById("welcome-message").textContent =
        `${roleNames[role] || role} Dashboard`;

    document.getElementById("user-role").textContent =
        `Account role: ${role.replace("_", " ")}`;

    // Define the statistics relevant to each role.
    const statsByRole = {
        admin: [
            ["client-count", "Total Clients", data.clients],
            ["project-count", "Total Projects", data.projects],
            ["task-count", "Total Tasks", data.tasks],
            ["active-project-count", "Active Projects", data.activeProjects],
            ["completed-task-count", "Completed Tasks", data.completedTasks],
            ["pending-approval-count", "Pending Approvals", data.pendingApprovals],
            ["pending-revision-count", "Pending Revisions", data.pendingRevisions]
        ],

        manager: [
            ["client-count", "Total Clients", data.clients],
            ["project-count", "Total Projects", data.projects],
            ["task-count", "Total Tasks", data.tasks],
            ["active-project-count", "Active Projects", data.activeProjects],
            ["completed-task-count", "Completed Tasks", data.completedTasks],
            ["pending-approval-count", "Pending Approvals", data.pendingApprovals],
            ["pending-revision-count", "Pending Revisions", data.pendingRevisions]
        ],

        team_member: [
            ["client-count", "My Projects", data.projects],
            ["project-count", "My Tasks", data.tasks],
            ["task-count", "Pending Tasks", data.pendingTasks],
            ["active-project-count", "Completed Tasks", data.completedTasks],
            ["completed-task-count", "Pending Approvals", data.pendingApprovals],
            ["pending-approval-count", "Pending Revisions", data.pendingRevisions],
            ["pending-revision-count", "Unread Notifications", data.unreadNotifications]
        ],

        client: [
            ["client-count", "My Projects", data.projects],
            ["project-count", "Active Projects", data.activeProjects],
            ["task-count", "Pending Approvals", data.pendingApprovals],
            ["active-project-count", "Pending Revisions", data.pendingRevisions],
            ["completed-task-count", "Unread Notifications", data.unreadNotifications]
        ]
    };

    const stats = statsByRole[role] || [];

    // Update the existing statistic cards.
    const statIds = [
        "client-count",
        "project-count",
        "task-count",
        "active-project-count",
        "completed-task-count",
        "pending-approval-count",
        "pending-revision-count"
    ];

    statIds.forEach(id => {
        const element = document.getElementById(id);
        if (element) {
            element.closest(".stat-card")?.setAttribute("hidden", "");
        }
    });

    stats.forEach(([id, label, value]) => {
        const element = document.getElementById(id);
        if (!element) return;

        element.textContent = value ?? "—";

        const card = element.closest(".stat-card");
        if (card) {
            card.removeAttribute("hidden");

            const heading = card.querySelector(".stat-label, h3");
            if (heading) heading.textContent = label;
        }
    });

    if (window.CRM) {
        window.CRM.renderSidebar(role, "dashboard");
    }

    renderRecentProjects(data.recentProjects);
    renderUpcomingTasks(data.upcomingTasks);
}



function renderRecentProjects(projects) {
    const container = document.getElementById("recent-projects");
    container.replaceChildren();

    if (!projects || projects.length === 0) {
        container.textContent = "No recent projects found.";
        container.className = "empty-state";
        return;
    }

    container.className = "";

    projects.forEach((project) => {
        const item = document.createElement("div");
        item.className = "record-item";

        const title = document.createElement("h3");
        const link = document.createElement("a");
        link.href = `/project-details.html?id=${encodeURIComponent(project._id)}`;
        link.className = "table-link";
        link.textContent = project.name || project.title || "Untitled project";
        title.appendChild(link);

        const details = document.createElement("p");
        details.textContent =
            `Status: ${project.status || "Not specified"}`;

        item.append(title, details);
        container.appendChild(item);
    });
}

function renderUpcomingTasks(tasks) {
    const container = document.getElementById("upcoming-tasks");
    container.replaceChildren();

    if (!tasks || tasks.length === 0) {
        container.textContent = "No upcoming tasks found.";
        container.className = "empty-state";
        return;
    }

    container.className = "";

    tasks.forEach((task) => {
        const item = document.createElement("div");
        item.className = "record-item";

        const title = document.createElement("h3");
        title.textContent =
            task.title || task.name || "Untitled task";

        const details = document.createElement("p");
        let deadlineText = "Deadline not specified";

        if (task.deadline) {
            const deadline = new Date(task.deadline);

            deadlineText = Number.isNaN(deadline.getTime())
                ? `Deadline: ${task.deadline}`
                : `Deadline: ${deadline.toLocaleDateString()}`;
        }

        details.textContent =
            `${deadlineText} · Status: ${task.status || "Not specified"}`;

        item.append(title, details);
        container.appendChild(item);
    });
}

