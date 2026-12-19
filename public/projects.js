
const projectsTableBody = document.getElementById("projects-table-body");
const searchInput = document.getElementById("project-search");
let currentRole = "";
let editingProjectId = null;
let clientsById = new Map();

let allProjects = [];

document.getElementById("logout-btn").addEventListener("click", async () => {
    try {
        await fetch("/logout", { method: "POST" });
    } catch {}
    sessionStorage.removeItem("crmToken");
    sessionStorage.removeItem("crmRole");
    window.location.replace("/");
});

async function loadProjects() {
    try {
        const response = await fetch("/projects", {
            credentials: "same-origin"
        });

        if (!response.ok) {
            throw new Error("Failed to load projects");
        }

        // The API returns a plain array of projects.
        allProjects = await response.json();

        renderProjects(allProjects);
    } catch (error) {
        console.error("Error loading projects:", error);

        projectsTableBody.innerHTML = `
            <tr>
                <td colspan="6">Unable to load projects.</td>
            </tr>
        `;
    }
}

function renderProjects(projects) {

    projectsTableBody.innerHTML = "";

    if (projects.length === 0) {
        projectsTableBody.innerHTML = `
            <tr>
                <td colspan="6">No projects found.</td>
            </tr>
        `;
        return;
    }

    projects.forEach(project => {
        const row = document.createElement("tr");


        const canEdit = ["admin", "manager"].includes(currentRole);
        const canDelete = currentRole === "admin";

        row.innerHTML = `
                    <td>
                        <a href="/project-details.html?id=${encodeURIComponent(String(project._id))}" class="table-link">
                            ${escapeHTML(project.name || "Untitled")}
                        </a>
                    </td>
                   <td>
    ${escapeHTML(project.clientName || "Unknown client")}
    <small class="project-client-company">
        ${escapeHTML(project.clientCompany || "Unknown company")}
    </small>
</td>
                    <td><span class="status-pill pill-${escapeHTML(String(project.status || "planning").toLowerCase().replace(/_/g, "-"))}">${escapeHTML(String(project.status || "—").replace(/_/g, " "))}</span></td>
                    <td>${formatDate(project.startDate)}</td>
                    <td>${formatDate(project.deadline)}</td>
                    <td class="project-actions">
                        <a href="/project-details.html?id=${encodeURIComponent(String(project._id))}" class="open-project-btn">Open</a>
                        ${canEdit
                ? `<button class="edit-project-btn" data-id="${escapeHTML(String(project._id))}">Edit</button>`
                : ""
            }
                        ${canDelete
                ? `<button class="delete-project-btn" data-id="${escapeHTML(String(project._id))}">Delete</button>`
                : ""
            }
                        ${["admin", "manager"].includes(currentRole)
                ? `<button class="assign-project-btn" data-id="${escapeHTML(String(project._id))}">Assign Team</button>`
                : ""
            }
                    </td>
`;


        projectsTableBody.appendChild(row);
    });
}

function formatDate(date) {
    if (!date) return "—";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "—";

    return parsedDate.toLocaleDateString();
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function filterAndRenderProjects() {
    const query = searchInput.value.trim().toLowerCase();

    const filteredProjects = allProjects.filter(project =>
        (project.name || "").toLowerCase().includes(query) ||
        (project.status || "").toLowerCase().includes(query) ||
        (project.clientName || "").toLowerCase().includes(query) ||
        (project.clientCompany || "").toLowerCase().includes(query)
    );

    renderProjects(filteredProjects);
}

searchInput.addEventListener("input", filterAndRenderProjects);
document.getElementById("search-btn")?.addEventListener("click", filterAndRenderProjects);





const addProjectBtn = document.getElementById("add-project-btn");
const projectFormContainer = document.getElementById("project-form-container");
const projectForm = document.getElementById("project-form");
const cancelProjectBtn = document.getElementById("cancel-project-btn");


projectsTableBody.addEventListener("click", async (event) => {
    const deleteButton = event.target.closest(".delete-project-btn");

    if (!deleteButton) return;

    const projectId = deleteButton.dataset.id;

    const project = allProjects.find(
        item => String(item._id) === projectId
    );

    if (!project) {
        alert("Project not found.");
        return;
    }

    const confirmed = await window.CRM.confirmDialog({
        title: "Delete Project",
        message: `Are you sure you want to delete "${project.name}"? This action cannot be undone.`,
        confirmText: "Delete Project"
    });

    if (!confirmed) return;

    try {
        const response = await fetch(
            `/projects/${encodeURIComponent(projectId)}`,
            {
                method: "DELETE",
                credentials: "same-origin"
            }
        );

        const result = await response.json();

        if (!response.ok) {
            window.CRM.showToast(result.message || "Could not delete project.", "error");
            return;
        }

        window.CRM.showToast("Project deleted successfully.", "success");

        await loadProjects();

    } catch (error) {
        console.error("Error deleting project:", error);
        window.CRM.showToast("Server error while deleting the project.", "error");
    }
});


projectsTableBody.addEventListener("click", (event) => {
    const editButton = event.target.closest(".edit-project-btn");

    if (!editButton) return;

    const projectId = editButton.dataset.id;

    const project = allProjects.find(
        item => String(item._id) === projectId
    );

    if (!project) {
        alert("Project not found.");
        return;
    }

    editingProjectId = String(project._id);

    document.getElementById("project-name").value =
        project.name || "";

    document.getElementById("project-client").value =
        String(project.clientId || "");

    document.getElementById("project-description").value =
        project.description || "";

    document.getElementById("project-status").value =
        project.status || "planning";

    document.getElementById("project-start-date").value =
        project.startDate ? String(project.startDate).slice(0, 10) : "";

    document.getElementById("project-deadline").value =
        project.deadline ? String(project.deadline).slice(0, 10) : "";

    document.getElementById("project-form-title").textContent =
        "Edit Project";

    projectForm.querySelector('[type="submit"]').textContent =
        "Update Project";

    projectFormContainer.hidden = false;

    projectFormContainer.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
});



addProjectBtn.addEventListener("click", () => {
    editingProjectId = null;
    projectForm.reset();
    document.getElementById("project-form-title").textContent =
        "Create New Project";
    projectForm.querySelector('[type="submit"]').textContent =
        "Save Project";
    projectFormContainer.hidden = false;
});


cancelProjectBtn.addEventListener("click", () => {
    editingProjectId = null;

    projectForm.reset();
    projectFormContainer.hidden = true;

    document.getElementById("project-form-title").textContent =
        "Create New Project";

    projectForm.querySelector('[type="submit"]').textContent =
        "Save Project";
});


projectForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const projectData = {
        name: document.getElementById("project-name").value.trim(),
        clientId: document.getElementById("project-client").value.trim(),
        description: document.getElementById("project-description").value.trim(),
        status: document.getElementById("project-status").value,
        startDate: document.getElementById("project-start-date").value || null,
        deadline: document.getElementById("project-deadline").value || null
    };


    try {
        const isEditing = editingProjectId !== null;

        const response = await fetch(
            isEditing
                ? `/projects/${encodeURIComponent(editingProjectId)}`
                : "/projects",
            {
                method: isEditing ? "PATCH" : "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(projectData)
            }
        );

        const result = await response.json();

        if (!response.ok) {
            alert(result.message || "Could not save project.");
            return;
        }

        window.CRM.showToast(
            isEditing ? "Project updated successfully." : "Project created successfully.",
            "success"
        );

        editingProjectId = null;
        projectForm.reset();
        projectFormContainer.hidden = true;

        document.getElementById("project-form-title").textContent =
            "Create New Project";

        projectForm.querySelector('[type="submit"]').textContent =
            "Save Project";

        await loadProjects();

    } catch (error) {
        console.error("Error saving project:", error);
        alert("Server error while saving the project.");
    }

});




async function loadClientOptions() {
    const clientSelect = document.getElementById("project-client");

    clientsById.clear();

    // Only roles allowed to list clients should request this endpoint.
    if (!["admin", "manager"].includes(currentRole)) {
        return;
    }

    try {
        let page = 1;
        let totalPages = 1;
        const clients = [];

        do {
            const response = await fetch(
                `/client?page=${page}&limit=10`,
                {
                    credentials: "same-origin"
                }
            );

            if (!response.ok) {
                throw new Error(`Client request failed: ${response.status}`);
            }

            const result = await response.json();

            clients.push(...(result.data || []));
            totalPages = result.totalPages || 1;
            page++;
        } while (page <= totalPages);

        clients.forEach(client => {
            clientsById.set(String(client._id), client);
        });

        // Populate the existing Create/Edit form dropdown.
        if (clientSelect) {
            clientSelect.innerHTML =
                '<option value="">Select a client</option>';

            clients.forEach(client => {
                const option = document.createElement("option");
                option.value = String(client._id);
                option.textContent =
                    `${client.name || "Unnamed"} — ${client.company || "No company"}`;

                clientSelect.appendChild(option);
            });

            if (clients.length === 0) {
                clientSelect.innerHTML =
                    '<option value="">No clients found</option>';
            }
        }
    } catch (error) {
        console.error("Error loading clients:", error);

        if (clientSelect) {
            clientSelect.innerHTML =
                '<option value="">Unable to load clients</option>';
        }
    }
}









async function setupProjectPermissions() {
    const addButton = document.getElementById("add-project-btn");
    const pageTitle = document.getElementById("page-title");
    const pageDescription = document.getElementById("page-description");
    const topbarTitle = document.getElementById("page-topbar-title");

    try {
        const response = await fetch("/dashboard", {
            credentials: "same-origin"
        });

        if (!response.ok) {
            throw new Error("Could not get user role");
        }

        const result = await response.json();

        currentRole = result.role || "";
        setupRoleBasedSidebar()

        const isAdmin = currentRole === "admin";
        const isManager = currentRole === "manager";
        const isTeamMember = currentRole === "team_member";
        const isClient = currentRole === "client";

        // Show project creation only to admin and manager.
        addButton.hidden = !(isAdmin || isManager);

        // Change the page heading based on role.
        if (isTeamMember) {
            pageTitle.textContent = "My Projects";
            pageDescription.textContent =
                "View your assigned projects, deadlines, and progress.";
            topbarTitle.textContent = "My Projects";
        } else if (isClient) {
            pageTitle.textContent = "My Projects";
            pageDescription.textContent =
                "Track your projects and their current progress.";
            topbarTitle.textContent = "My Projects";
        } else {
            pageTitle.textContent = "Projects";
            pageDescription.textContent =
                "Track projects, deadlines, and progress.";
            topbarTitle.textContent = "Projects";
        }

        // Hide client and team-assignment forms from unauthorized roles.
        document.getElementById("project-form-container").hidden = true;
        document.getElementById("assign-team-container").hidden = true;

    } catch (error) {
        console.error("Error checking project permissions:", error);
        addButton.hidden = true;
    }
}





function setupRoleBasedSidebar() {
    if (window.CRM) {
        window.CRM.renderSidebar(currentRole, "projects");
        return;
    }
    const dashboardLink = document.getElementById("sidebar-dashboard");
    const taskLink = document.getElementById("sidebar-tasks");
    const clientsLink = document.getElementById("sidebar-clients");
    const businessLabel = document.getElementById("sidebar-business-label");
    const invoicesLink = document.getElementById("sidebar-invoices");
    const teamLink = document.getElementById("sidebar-team");
    const profileLink = document.getElementById("sidebar-profile");

    const isTeamMember = currentRole === "team_member";
    const isClient = currentRole === "client";
    const isAdmin = currentRole === "admin";

    // Redirect each role to its own dashboard.
    if (currentRole === "team_member") {
        dashboardLink.href = "/team-dashboard.html";
        dashboardLink.querySelector("span:last-child").textContent = "Dashboard";
    } else if (currentRole === "client") {
        dashboardLink.href = "/client-dashboard.html";
    } else if (currentRole === "manager") {
        dashboardLink.href = "/manager-dashboard.html";
    } else {
        dashboardLink.href = "/dashboard.html";
    }

    // Apply consistent role-based visibility
    taskLink.hidden = isClient;
    clientsLink.hidden = isTeamMember || isClient;
    businessLabel.hidden = isTeamMember;
    invoicesLink.hidden = isTeamMember;
    teamLink.hidden = isTeamMember || isClient;
    if (profileLink) {
        profileLink.hidden = !isAdmin;
    }

    // Give shared navigation role-appropriate labels.
    if (isTeamMember || isClient) {
        document.querySelector("#sidebar-projects span:last-child")
            .textContent = "My Projects";
    }

    if (isTeamMember) {
        document.querySelector("#sidebar-tasks span:last-child")
            .textContent = "My Tasks";
    }
    document.querySelector(".sidebar-nav")
    .classList.remove("role-loading");
}


const assignTeamContainer = document.getElementById("assign-team-container");
const assignTeamForm = document.getElementById("assign-team-form");
const teamMembersSelect = document.getElementById("team-members-select");
const cancelAssignBtn = document.getElementById("cancel-assign-btn");

let assigningProjectId = null;

async function loadTeamMembers() {
    const response = await fetch("/users/team", {
        credentials: "same-origin"
    });

    if (!response.ok) {
        throw new Error("Could not load users");
    }

    const users = await response.json();

    teamMembersSelect.innerHTML = "";

    users
        .filter(user => user.role === "team_member")
        .forEach(user => {
            const option = document.createElement("option");
            option.value = user._id;
            option.textContent = user.name || user.email || user._id;
            teamMembersSelect.appendChild(option);
        });
}

projectsTableBody.addEventListener("click", async event => {
    const button = event.target.closest(".assign-project-btn");

    if (!button) return;

    assigningProjectId = button.dataset.id;

    try {
        await loadTeamMembers();

        const project = allProjects.find(
            item => String(item._id) === assigningProjectId
        );

        if (!project) {
            throw new Error("Project not found");
        }

        const assignedIds = (project.assignedUsers || []).map(String);

        Array.from(teamMembersSelect.options).forEach(option => {
            option.selected = assignedIds.includes(option.value);
        });

        assignTeamContainer.hidden = false;
        assignTeamContainer.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    } catch (error) {
        console.error(error);
        alert("Unable to load team members. Check the /users endpoint.");
    }
});

cancelAssignBtn.addEventListener("click", () => {
    assigningProjectId = null;
    assignTeamForm.reset();
    assignTeamContainer.hidden = true;
});

assignTeamForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!assigningProjectId) return;

    const assignedUsers = Array.from(teamMembersSelect.selectedOptions)
        .map(option => option.value);

    try {
        const response = await fetch(
            `/projects/${encodeURIComponent(assigningProjectId)}/assign`,
            {
                method: "PATCH",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ assignedUsers })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            alert(result.message || "Could not assign team members.");
            return;
        }

        window.CRM.showToast("Team assignment saved.", "success");
        assigningProjectId = null;
        assignTeamForm.reset();
        assignTeamContainer.hidden = true;

        await loadProjects();
    } catch (error) {
        console.error(error);
        alert("Server error while assigning team members.");
    }
});



async function initializeProjectsPage() {
    await setupProjectPermissions();
    await loadClientOptions();
    await loadProjects();
}

initializeProjectsPage();
