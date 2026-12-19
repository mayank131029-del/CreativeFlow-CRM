
let currentUserRole = null;
const tableBody = document.getElementById("clients-table-body");
const message = document.getElementById("clients-message");
const searchInput = document.getElementById("client-search");
const pageInfo = document.getElementById("page-info");

async function getCurrentUserRole() {
    const data = await window.CRM.apiRequest("/dashboard");
    return data.role;
}


let currentPage = 1;
const pageLimit = 10;
let totalPages = 1;

document.getElementById("logout-btn").addEventListener("click", async () => {
    try {
        await fetch("/logout", { method: "POST" });
    } catch {}
    sessionStorage.removeItem("crmToken");
    sessionStorage.removeItem("crmRole");
    window.location.replace("/");
});

async function loadClients() {
    message.textContent = "Loading clients...";
    tableBody.replaceChildren();

    const params = new URLSearchParams({
        search: searchInput.value.trim(),
        page: currentPage,
        limit: pageLimit,
        sort: "createdAt",
        order: "desc"
    });

    try {
        const response = await fetch(`/client?${params}`, {
            credentials: "same-origin"
        });

        if (response.status === 401 || response.status === 403) {
            sessionStorage.removeItem("crmToken");
            window.location.href = "/";
            return;
        }

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Could not load clients.");
        }

        totalPages = Math.max(1, result.totalPages || 0);
        pageInfo.textContent =
            `Page ${result.page} of ${totalPages}`;

        document.getElementById("prev-page").disabled =
            currentPage <= 1;

        document.getElementById("next-page").disabled =
            currentPage >= totalPages;

        if (result.data.length === 0) {
            message.textContent = "No clients found.";
            return;
        }

        message.textContent = `${result.totalClients} client(s) found.`;

        result.data.forEach((client) => {
            const row = document.createElement("tr");

            [client.name, client.company, client.email].forEach((value) => {
                const cell = document.createElement("td");
                cell.textContent = value || "—";
                row.appendChild(cell);
            });


            const actionsCell = document.createElement("td");

            const editButton = document.createElement("button");
            editButton.textContent = "Edit";
            editButton.className = "client-edit-btn";

            editButton.addEventListener("click", () => {
                openEditClient(client);
            });

            actionsCell.appendChild(editButton);

            if (currentUserRole === "admin") {
                const deleteButton = document.createElement("button");
                deleteButton.textContent = "Delete";
                deleteButton.className = "client-delete-btn";

                deleteButton.addEventListener("click", () => {
                    deleteClient(client._id, client.name);
                });

                actionsCell.appendChild(deleteButton);
            }

            row.appendChild(actionsCell);


            tableBody.appendChild(row);
        });
    } catch (error) {
        message.textContent = error.message;
    }
}

async function deleteClient(clientId, clientName) {
    const confirmed = await window.CRM.confirmDialog({
        title: "Delete Client",
        message: `Are you sure you want to delete "${clientName}"?`,
        confirmText: "Delete Client"
    });

    if (!confirmed) return;

    try {
        const response = await fetch(`/client/${clientId}`, {
            method: "DELETE",
            credentials: "same-origin"
        });

        const result = await response.json();

        if (response.status === 401 || response.status === 403) {
            message.textContent =
                result.message || "You don't have permission to delete clients.";
            return;
        }

        if (!response.ok) {
            throw new Error(result.message || "Failed to delete client.");
        }

        await loadClients();
        message.textContent = "Client deleted successfully.";
    } catch (error) {
        message.textContent = error.message;
    }
}


document.getElementById("search-btn").addEventListener("click", () => {
    currentPage = 1;
    loadClients();
});

searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
        currentPage = 1;
        loadClients();
    }
});

document.getElementById("prev-page").addEventListener("click", () => {
    if (currentPage > 1) {
        currentPage--;
        loadClients();
    }
});

document.getElementById("next-page").addEventListener("click", () => {
    if (currentPage < totalPages) {
        currentPage++;
        loadClients();
    }
});



const clientModal = document.getElementById("client-modal");


document.getElementById("add-client-btn").addEventListener("click", () => {
    resetClientForm();
    clientModal.classList.remove("hidden");
});



function closeClientModal() {
    clientModal.classList.add("hidden");
    resetClientForm();
}


document.getElementById("close-client-modal").addEventListener("click", closeClientModal);
document.getElementById("cancel-client-form").addEventListener("click", closeClientModal);


function openEditClient(client) {
    document.getElementById("client-name").value = client.name;
    document.getElementById("client-company").value = client.company;
    document.getElementById("client-email").value = client.email;

    formMessage.textContent = "";
    document.querySelector(".client-form-header h2").textContent =
        "Edit Client";

    saveClientBtn.textContent = "Update Client";

    clientModal.classList.remove("hidden");

    addClientForm.dataset.editId = client._id;
}

function resetClientForm() {
    addClientForm.reset();

    delete addClientForm.dataset.editId;

    formMessage.textContent = "";

    document.querySelector(".client-form-header h2").textContent =
        "Add New Client";

    saveClientBtn.textContent = "Save Client";
    saveClientBtn.disabled = false;
}




const addClientForm = document.getElementById("add-client-form");
const formMessage = document.getElementById("client-form-message");
const saveClientBtn = document.getElementById("save-client-btn");

addClientForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    formMessage.textContent = "";

    const clientData = {
        name: document.getElementById("client-name").value.trim(),
        company: document.getElementById("client-company").value.trim(),
        email: document.getElementById("client-email").value.trim()
    };

    saveClientBtn.disabled = true;
    saveClientBtn.textContent = "Saving...";

    try {

        const editId = addClientForm.dataset.editId;
        const isEditing = Boolean(editId);

        const response = await fetch(
            isEditing ? `/client/${editId}` : "/client",
            {
                method: isEditing ? "PUT" : "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(clientData)
            }
        );


        const result = await response.json();

        if (response.status === 401 || response.status === 403) {
            formMessage.textContent =
                result.message || "You don't have permission to add clients.";
            return;
        }

        if (!response.ok) {
            throw new Error(result.message || "Failed to create client.");
        }

        addClientForm.reset();
        delete addClientForm.dataset.editId;

        document.querySelector(".client-form-header h2").textContent =
            "Add New Client";
        closeClientModal();

        currentPage = 1;
        searchInput.value = "";
        await loadClients();

        message.textContent = isEditing
            ? "Client updated successfully."
            : "Client added successfully.";
    } catch (error) {
        formMessage.textContent = error.message;
    } finally {
        saveClientBtn.disabled = false;
        saveClientBtn.textContent = addClientForm.dataset.editId
            ? "Update Client"
            : "Save Client";
    }
});

async function initializeClientsPage() {
    try {
        currentUserRole = await getCurrentUserRole();

        if (window.CRM) {
            window.CRM.renderSidebar(currentUserRole, "clients");
        }

        const addButton = document.getElementById("add-client-btn");

        if (currentUserRole !== "admin") {
            addButton.hidden = true;
        }

        await loadClients();
    } catch (error) {
        message.textContent = error.message;
    }
}

initializeClientsPage();