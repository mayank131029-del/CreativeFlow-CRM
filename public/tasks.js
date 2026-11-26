
const token = sessionStorage.getItem("crmToken");

const taskProjectSelect = document.getElementById("task-project");
const taskAssigneeSelect = document.getElementById("task-assignee");
const tasksMessage = document.getElementById("tasks-message");

const addTaskBtn = document.getElementById("add-task-btn");
const taskFormContainer = document.getElementById("task-form-container");
const cancelTaskBtn = document.getElementById("cancel-task-btn");
const filterTaskStatus = document.getElementById("filter-task-status");
const filterTaskPriority = document.getElementById("filter-task-priority");
filterTaskStatus.addEventListener("change", loadTasks);
filterTaskPriority.addEventListener("change", loadTasks);

addTaskBtn.addEventListener("click", () => {
    if (!["admin", "manager"].includes(currentRole)) {
        return;
    }

    taskFormContainer.hidden = false;
});

cancelTaskBtn.addEventListener("click", () => {
    editingTaskId = null;

    taskForm.reset();

    document.getElementById("task-form-title").textContent = "Add Task";

    taskFormContainer.style.display = "none";
});

let allProjects = [];
let currentRole = "";
let teamMembersMap = {};
let editingTaskId = null;

if (!token) {
    window.location.href = "/";
}


document.getElementById("logout-btn").addEventListener("click", () => {
    sessionStorage.removeItem("crmToken");
    window.location.href = "/";
});

const taskForm = document.getElementById("task-form");

taskForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const taskData = {
        title: document.getElementById("task-title").value.trim(),
        projectId: taskProjectSelect.value,
        assignedTo: taskAssigneeSelect.value,
        description: document.getElementById("task-description").value.trim(),
        priority: document.getElementById("task-priority").value,
        status: document.getElementById("task-status").value,
        deadline: document.getElementById("task-deadline").value
    };

    try {
        const url = editingTaskId
            ? `/tasks/${editingTaskId}`
            : "/tasks";

        const method = editingTaskId ? "PATCH" : "POST";

        const response = await fetch(url, {
            method: method,
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify(taskData)
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Failed to create task");
        }

        editingTaskId = null;
        document.getElementById("task-form-title").textContent = "Add Task";
        taskForm.reset();

        taskFormContainer.style.display = "none";

        await loadTaskAssignees("");
        await loadTasks();

    } catch (error) {
        console.error("Error creating task:", error);
        tasksMessage.textContent = error.message;
    }
});

async function loadTaskProjects() {
    try {
        taskProjectSelect.innerHTML =
            '<option value="">Loading projects...</option>';

        const response = await fetch("/projects", {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (!response.ok) {
            throw new Error("Could not load projects");
        }

        const projects = await response.json();

        allProjects = projects;
        console.log("Projects with assigned users:", allProjects);

        taskProjectSelect.innerHTML =
            '<option value="">Select a project</option>';

        projects.forEach(project => {
            const option = document.createElement("option");

            option.value = project._id;
            option.textContent = project.name;

            taskProjectSelect.appendChild(option);
        });

        if (projects.length === 0) {
            tasksMessage.textContent = "No projects available.";
        }
    } catch (error) {
        console.error(error);

        taskProjectSelect.innerHTML =
            '<option value="">Failed to load projects</option>';

        tasksMessage.textContent =
            "Unable to load projects. Please try again.";
    }
}

async function loadTaskAssignees(projectId) {
    try {
        taskAssigneeSelect.innerHTML =
            '<option value="">Loading team members...</option>';

        taskAssigneeSelect.disabled = true;

        if (!projectId) {
            taskAssigneeSelect.innerHTML =
                '<option value="">Select a project first</option>';
            return;
        }

        const response = await fetch(
            `/projects/${projectId}/team`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        if (!response.ok) {
            throw new Error("Could not load team members");
        }

        const teamMembers = await response.json();
        teamMembers.forEach(member => {
            teamMembersMap[member._id] = member.name;
        });

        taskAssigneeSelect.innerHTML =
            '<option value="">Select a team member</option>';

        if (teamMembers.length === 0) {
            taskAssigneeSelect.innerHTML =
                '<option value="">No team members assigned</option>';
            return;
        }

        teamMembers.forEach(member => {
            const option = document.createElement("option");
            option.value = member._id;
            option.textContent = member.name;
            taskAssigneeSelect.appendChild(option);
        });

        taskAssigneeSelect.disabled = false;

    } catch (error) {
        console.error("Error loading assignees:", error);

        taskAssigneeSelect.innerHTML =
            '<option value="">Failed to load team members</option>';
    } finally {
        if (taskAssigneeSelect.options.length > 0 &&
            taskAssigneeSelect.options[0].value !== "" ||
            taskAssigneeSelect.options.length > 1) {
            taskAssigneeSelect.disabled = false;
        }
    }
}


taskProjectSelect.addEventListener("change", () => {
    loadTaskAssignees(taskProjectSelect.value);
});

async function loadTasks() {
    try {

        tasksMessage.textContent = "Loading tasks...";

        const response = await fetch("/tasks", {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (!response.ok) {
            const errorText = await response.text();

            console.error("Tasks API error:", response.status, errorText);

            throw new Error(`Could not load tasks: ${response.status}`);
        }

        const tasks = await response.json();

        const tableBody = document.getElementById("tasks-table-body");
        tableBody.innerHTML = "";

        if (tasks.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="7">No tasks found.</td>
                </tr>
            `;
            tasksMessage.textContent = "";
            return;
        }


        const selectedStatus = filterTaskStatus.value;
        const selectedPriority = filterTaskPriority.value;

        const filteredTasks = tasks.filter(task => {
            const matchesStatus =
                !selectedStatus || task.status === selectedStatus;

            const matchesPriority =
                !selectedPriority || task.priority === selectedPriority;

            return matchesStatus && matchesPriority;
        });


        filteredTasks.forEach(task => {
            const project = allProjects.find(
                item => String(item._id) === String(task.projectId)
            );

            const row = document.createElement("tr");
            const isOverdue =
                task.status !== "completed" &&
                task.deadline &&
                new Date(task.deadline) < new Date();

            const isUrgent =
                task.priority === "high" &&
                task.status !== "completed";

            if (isOverdue) {
                row.classList.add("task-overdue");
            } else if (isUrgent) {
                row.classList.add("task-urgent");
            }

            row.innerHTML = `
                <td>${escapeHTML(task.title)}</td>
                <td>${escapeHTML(project?.name || "Unknown project")}</td>
                <td>${escapeHTML(teamMembersMap[String(task.assignedTo)] || "Unknown")}</td>
                <td>${escapeHTML(task.priority || "medium")}</td>
               <td>
    <div class="status-control">
        <span class="status-badge status-${escapeHTML(
                String(task.status).toLowerCase().replace(/_/g, "-")
            )}">
            ${escapeHTML(String(task.status).replace(/_/g, " "))}
        </span>

        <select
            class="task-status-select"
            data-id="${escapeHTML(String(task._id))}"
            aria-label="Change task status"
        >
            <option value="todo" ${task.status === "todo" ? "selected" : ""}>To Do</option>
            <option value="in_progress" ${task.status === "in_progress" ? "selected" : ""}>In Progress</option>
            <option value="review" ${task.status === "review" ? "selected" : ""}>In Review</option>
            <option value="completed" ${task.status === "completed" ? "selected" : ""}>Completed</option>
        </select>
    </div>
</td>
                <td>${task.deadline ? new Date(task.deadline).toLocaleDateString() : "—"}</td>
               <td class="task-actions">
    ${["admin", "manager"].includes(currentRole)
                    ? `
                <button
                    type="button"
                    class="edit-task-btn"
                    data-id="${escapeHTML(String(task._id))}"
                >
                    Edit
                </button>
            `
                    : ""
                }

    ${currentRole === "admin"
                    ? `
                <button
                    type="button"
                    class="delete-task-btn"
                    data-id="${escapeHTML(String(task._id))}"
                >
                    Delete
                </button>
            `
                    : ""
                }
</td>
            `;

            tableBody.appendChild(row);
        });

        tasksMessage.textContent = "";
    } catch (error) {
        console.error(error);
        tasksMessage.textContent = "Unable to load tasks. Check the browser console.";
    }
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}


async function loadAllTeamMembers() {
    teamMembersMap = {};

    for (const project of allProjects) {
        try {
            const response = await fetch(
                `/projects/${project._id}/team`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            if (!response.ok) continue;

            const members = await response.json();

            members.forEach(member => {
                teamMembersMap[String(member._id)] = member.name;
            });
        } catch (error) {
            console.error("Error loading project team:", error);
        }
    }
}


document.getElementById("tasks-table-body").addEventListener("change", async (event) => {
    if (!event.target.classList.contains("task-status-select")) {
        return;
    }

    const taskId = event.target.dataset.id;
    const newStatus = event.target.value;

    try {
        const response = await fetch(`/tasks/${taskId}`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
                status: newStatus
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Failed to update task status");
        }

        tasksMessage.textContent = "Task status updated successfully.";
        await loadTasks()
    } catch (error) {
        console.error("Error updating task status:", error);
        tasksMessage.textContent = error.message;

        // Reload the table to restore the actual saved status.
        await loadTasks();
    }
});


document.getElementById("tasks-table-body").addEventListener("click", async (event) => {
    const deleteButton = event.target.closest(".delete-task-btn");

    if (!deleteButton) return;

    const taskId = deleteButton.dataset.id;

    const confirmed = confirm(
        "Are you sure you want to delete this task?"
    );

    if (!confirmed) return;

    try {
        const response = await fetch(`/tasks/${taskId}`, {
            method: "DELETE",
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Failed to delete task");
        }

        tasksMessage.textContent = "Task deleted successfully.";
        await loadTasks();

    } catch (error) {
        tasksMessage.textContent = error.message;
    }
});



function roleBasedSidebar() {
    const sidebarPermissions = {
        "sidebar-dashboard": ["admin", "manager", "team_member", "client"],
        "sidebar-clients": ["admin", "manager"],
        "sidebar-projects": ["admin", "manager", "team_member", "client"],
        "sidebar-tasks": ["admin", "manager", "team_member"],
        "sidebar-business-label": ["admin", "manager"],
        "sidebar-invoices": ["admin", "manager", "client"],
        "sidebar-team": ["admin"]
    };

    // Show or hide sidebar items according to the logged-in role
    for (const [id, allowedRoles] of Object.entries(sidebarPermissions)) {
        const element = document.getElementById(id);

        if (element) {
            element.style.display = allowedRoles.includes(currentRole)
                ? ""
                : "none";
        }
    }

    // Set the correct dashboard URL for each role
    const dashboardLink = document.getElementById("sidebar-dashboard");

    if (dashboardLink) {
        if (currentRole === "manager") {
            dashboardLink.href = "/manager-dashboard.html";
        } else if (currentRole === "team_member") {
            dashboardLink.href = "/team-dashboard.html";
        } else if (currentRole === "client") {
            dashboardLink.href = "/client-dashboard.html";
        } else {
            dashboardLink.href = "/dashboard.html";
        }
    }

    const sidebarNav = document.querySelector(".sidebar-nav");

if (sidebarNav) {
    sidebarNav.classList.remove("role-loading");
}
}


document.getElementById("tasks-table-body").addEventListener("click", async (event) => {
    const editButton = event.target.closest(".edit-task-btn");

    if (!editButton) return;

    const taskId = editButton.dataset.id;

    try {
        const response = await fetch(`/tasks/${taskId}`, {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        const task = await response.json();

        if (!response.ok) {
            throw new Error(task.message || "Failed to load task");
        }

        editingTaskId = taskId;

        document.getElementById("task-form-title").textContent = "Edit Task";
        document.getElementById("task-title").value = task.title || "";
        document.getElementById("task-description").value = task.description || "";
        document.getElementById("task-priority").value = task.priority || "medium";
        document.getElementById("task-status").value = task.status || "todo";
        document.getElementById("task-deadline").value =
            task.deadline ? new Date(task.deadline).toISOString().slice(0, 10) : "";

        taskFormContainer.style.display = "block";

        taskProjectSelect.value = String(task.projectId);

        await loadTaskAssignees(taskProjectSelect.value);

        taskAssigneeSelect.value = String(task.assignedTo);

    } catch (error) {
        tasksMessage.textContent = error.message;
    }
});


async function loadCurrentUser() {
    const response = await fetch("/me", {
        headers: {
            Authorization: `Bearer ${token}`
        }
    });

    const data = await response.json();

    console.log("Me response:", data);

    if (!response.ok) {
        throw new Error(data.message || "Could not load current user");
    }

    currentRole = data.user.role;

    roleBasedSidebar();
    // Only Admin and Manager can create tasks
    addTaskBtn.hidden = !["admin", "manager"].includes(currentRole);
}

async function initializeTasksPage() {
    await loadCurrentUser();
    await loadTaskProjects();
    await loadAllTeamMembers();
    await loadTasks();
}
initializeTasksPage();