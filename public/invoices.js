
const API_URL = "";

let currentRole = "";
let allProjects = [];



const token = sessionStorage.getItem("crmToken");

const invoiceTableBody = document.getElementById("invoice-table-body");
const invoiceMessage = document.getElementById("invoice-message");
const invoiceCount = document.getElementById("invoice-count");


async function loadInvoices() {
    invoiceMessage.textContent = "Loading invoices...";
    invoiceTableBody.innerHTML = "";

    try {
        const headers = {
            Authorization: `Bearer ${token}`
        };

        // Load invoices first
        const invoiceResponse = await fetch("/invoices", { headers });
        const invoiceData = await invoiceResponse.json();

        if (!invoiceResponse.ok) {
            throw new Error(
                invoiceData.message || "Failed to load invoices."
            );
        }

        const invoices = invoiceData.invoices || [];

        // Load clients and projects to get their names
        const [clientResponse, projectResponse] = await Promise.all([
            fetch("/client", { headers }),
            fetch("/projects", { headers })
        ]);

        if (!clientResponse.ok || !projectResponse.ok) {
            throw new Error(
                "Could not load client or project names. Check API permissions."
            );
        }

        const clientData = await clientResponse.json();
        const projectData = await projectResponse.json();

        // Support common API response formats
        const clients = Array.isArray(clientData)
            ? clientData
            : clientData.data || clientData.clients || [];

        const projects = Array.isArray(projectData)
            ? projectData
            : projectData.projects || [];

        // Create lookup maps using MongoDB IDs
        const clientMap = new Map(
            clients.map(client => [
                String(client._id),
                client.name || client.companyName || client.clientName
            ])
        );

        const projectMap = new Map(
            projects.map(project => [
                String(project._id),
                project.name || project.projectName || project.title
            ])
        );

        invoiceCount.textContent = `${invoices.length} invoices`;

        // Update summary cards
        const paidInvoices = invoices.filter(
            invoice => invoice.status === "paid"
        );

        const outstandingInvoices = invoices.filter(
            invoice => !["paid", "cancelled"].includes(invoice.status)
        );

        document.getElementById("summary-total").textContent =
            invoices.length;

        document.getElementById("summary-paid").textContent =
            paidInvoices.length;

        document.getElementById("summary-outstanding").textContent =
            "₹" + outstandingInvoices.reduce(
                (total, invoice) => total + Number(invoice.amount || 0),
                0
            ).toLocaleString("en-IN");

        if (invoices.length === 0) {
            invoiceMessage.textContent = "No invoices found.";
            return;
        }

        invoices.forEach(invoice => {
            const row = document.createElement("tr");

            const clientId = invoice.clientId?._id || invoice.clientId;
            const projectId = invoice.projectId?._id || invoice.projectId;

            const clientName = clientMap.get(String(clientId));
            const projectName = projectMap.get(String(projectId));

            const status = (invoice.status || "draft").toLowerCase();

            row.innerHTML = `
                <td>${escapeHTML(invoice.invoiceNumber || "—")}</td>
                <td>${escapeHTML(clientName || "Client not found")}</td>
                <td>${escapeHTML(projectName || "Project not found")}</td>
                <td>₹${Number(invoice.amount || 0).toLocaleString("en-IN")}</td>
                <td>${invoice.dueDate
                    ? new Date(invoice.dueDate).toLocaleDateString("en-IN")
                    : "—"}</td>
                <td>
                    <span class="invoice-status status-${escapeHTML(status)}">
                        ${escapeHTML(status)}
                    </span>
                </td>
                <td>
    <div class="invoice-actions">
        <button type="button"
            class="invoice-action-btn"
            data-action="edit"
            data-id="${escapeHTML(invoice._id)}"
            title="Edit invoice">Edit</button>

        <button type="button"
            class="invoice-action-btn"
            data-action="download"
            data-id="${escapeHTML(invoice._id)}"
            title="Download PDF">PDF</button>

        <button type="button"
            class="invoice-action-btn"
            data-action="share"
            data-id="${escapeHTML(invoice._id)}"
            title="Share invoice">Share</button>

        <button type="button"
            class="invoice-action-btn invoice-delete-btn"
            data-action="delete"
            data-id="${escapeHTML(invoice._id)}"
            title="Delete invoice">Delete</button>
    </div>
</td>
            `;

            invoiceTableBody.appendChild(row);
        });

        invoiceMessage.textContent = "";

    } catch (error) {
        console.error("Error loading invoices:", error);
        invoiceMessage.textContent = error.message;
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


loadInvoices();

// ================================
// DOM ELEMENTS
// ================================
const invoiceForm = document.getElementById("invoice-form");
const clientSelect = document.getElementById("invoice-client");
const projectSelect = document.getElementById("invoice-project");
const invoiceNumberInput = document.getElementById("invoice-number");
if (invoiceNumberInput) {
    invoiceNumberInput.readOnly = true;
    invoiceNumberInput.placeholder = "Generated automatically";
}
const amountInput = document.getElementById("invoice-amount");
const dueDateInput = document.getElementById("invoice-due-date");
const notesInput = document.getElementById("invoice-notes");
const messageBox = document.getElementById("invoice-form-message");
const submitButton = document.getElementById("invoice-form-submit");

// ================================
// API HELPER
// ================================
async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

// ================================
// LOAD USER
// ================================
async function loadCurrentUser() {
    try {
        const data = await apiRequest("/me");
        const user = data.user || data;

        currentRole = user.role;

        roleBasedSidebar();

        return user;
    } catch (error) {
        console.error("Failed to load user:", error);
        window.location.href = "/login.html";
    }
}

// ================================
// ROLE-BASED SIDEBAR
// ================================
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

    for (const [id, allowedRoles] of Object.entries(sidebarPermissions)) {
        const element = document.getElementById(id);

        if (element) {
            element.style.display = allowedRoles.includes(currentRole)
                ? ""
                : "none";
        }
    }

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

// ================================
// LOAD CLIENTS
// ================================

async function loadClients() {
    try {
        clientSelect.innerHTML = `
            <option value="">Loading clients...</option>
        `;

        const data = await apiRequest("/client");



        let clients = [];

        if (Array.isArray(data)) {
            clients = data;
        } else if (Array.isArray(data.clients)) {
            clients = data.clients;
        } else if (Array.isArray(data.data)) {
            clients = data.data;
        } else if (data.client && Array.isArray(data.client)) {
            clients = data.client;
        }

        clientSelect.innerHTML = `
            <option value="">Select a client</option>
        `;

        if (clients.length === 0) {
            clientSelect.innerHTML = `
                <option value="">No clients found</option>
            `;
            console.warn("No clients returned by /client");
            return;
        }

        clients.forEach(client => {
            const option = document.createElement("option");

            option.value = client._id;

            option.textContent =
                client.name ||
                client.companyName ||
                client.clientName ||
                "Unnamed Client";

            clientSelect.appendChild(option);
        });

    } catch (error) {
        console.error("Failed to load clients:", error);

        clientSelect.innerHTML = `
            <option value="">Failed to load clients</option>
        `;

        showMessage(error.message || "Unable to load clients.", "error");
    }
}

// ================================
// LOAD PROJECTS
// ================================
async function loadProjects() {
    try {
        const data = await apiRequest("/projects");

        allProjects = Array.isArray(data)
            ? data
            : data.projects || [];

        projectSelect.innerHTML = `
            <option value="">Select a project</option>
        `;

        projectSelect.disabled = true;

    } catch (error) {
        console.error("Failed to load projects:", error);
        showMessage("Unable to load projects.", "error");
    }
}

// ================================
// FILTER PROJECTS BY CLIENT
// ================================
function filterProjectsByClient() {
    const selectedClientId = clientSelect.value;

    projectSelect.innerHTML = `
        <option value="">Select a project</option>
    `;

    if (!selectedClientId) {
        projectSelect.disabled = true;
        return;
    }

    const filteredProjects = allProjects.filter(project => {
        const projectClientId =
            project.clientId?._id ||
            project.clientId ||
            project.client?._id ||
            project.client;

        return String(projectClientId) === String(selectedClientId);
    });

    filteredProjects.forEach(project => {
        const option = document.createElement("option");

        option.value = project._id;
        option.textContent = project.name || "Untitled Project";

        projectSelect.appendChild(option);
    });

    projectSelect.disabled = filteredProjects.length === 0;

    if (filteredProjects.length === 0) {
        projectSelect.innerHTML = `
            <option value="">No projects available for this client</option>
        `;
    }
}

// ================================
// MESSAGE HANDLER
// ================================
function showMessage(message, type = "success") {
    if (!messageBox) return;

    messageBox.textContent = message;
    messageBox.className = `form-message ${type}`;
    messageBox.style.display = "block";
}

// ================================
// CREATE INVOICE
// ================================
async function createInvoice(event) {
    event.preventDefault();

    const clientId = clientSelect.value;
    const projectId = projectSelect.value;
    const amount = Number(amountInput.value);
    const dueDate = dueDateInput.value;
    const notes = notesInput.value.trim();

    // Basic validation
    if (!clientId || !projectId || !amount || !dueDate) {
        showMessage("Please fill in all required fields.", "error");
        return;
    }

    if (amount <= 0 || !Number.isFinite(amount)) {
        showMessage("Please enter a valid invoice amount.", "error");
        return;
    }


    const invoiceData = {
        clientId,
        projectId,
        amount,
        dueDate,
        notes
    };

    try {
        submitButton.disabled = true;
        submitButton.textContent = "Creating Invoice...";

        await apiRequest("/invoices", {
            method: "POST",
            body: JSON.stringify(invoiceData)
        });

        showMessage("Invoice created successfully!", "success");

        invoiceForm.reset();

        projectSelect.innerHTML = `
            <option value="">Select a project</option>
        `;

        projectSelect.disabled = true;

        // Redirect after successful creation
        setTimeout(() => {
            window.location.href = "/invoices.html";
        }, 1000);

    } catch (error) {
        showMessage(error.message || "Failed to create invoice.", "error");

    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Create Invoice";
    }
}

// ================================
// LOGOUT
// ================================
const logoutButton = document.getElementById("logout-btn");

if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
        try {
            await fetch("/logout", { method: "POST" });
        } catch (error) {
            console.error("Logout error:", error);
        }

        window.location.href = "/login.html";
    });
}

// ================================
// EVENT LISTENERS
// ================================
if (clientSelect) {
    clientSelect.addEventListener("change", filterProjectsByClient);
}

if (invoiceForm) {
    invoiceForm.addEventListener("submit", createInvoice);
}



const invoiceModal = document.getElementById("invoice-modal");
const openInvoiceModal = document.getElementById("open-invoice-modal");
const closeInvoiceModal = document.getElementById("close-invoice-modal");
const cancelInvoiceModal = document.getElementById("cancel-invoice-modal");

function showInvoiceModal() {
    invoiceModal.hidden = false;
    document.body.classList.add("modal-open");
    document.getElementById("invoice-client").focus();
}

function hideInvoiceModal() {
    resetInvoiceForm()
    invoiceModal.hidden = true;
    document.body.classList.remove("modal-open");
}

openInvoiceModal.addEventListener("click", showInvoiceModal);
closeInvoiceModal.addEventListener("click", hideInvoiceModal);
cancelInvoiceModal.addEventListener("click", hideInvoiceModal);

document.getElementById("invoice-modal-backdrop")
    .addEventListener("click", hideInvoiceModal);

document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !invoiceModal.hidden) {
        hideInvoiceModal();
    }
});






const invoiceTable = document.getElementById("invoice-table");

invoiceTable.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action][data-id]");

    if (!button) return;

    const action = button.dataset.action;
    const invoiceId = button.dataset.id;

    if (action === "edit") {
        await editInvoice(invoiceId);
    }

    if (action === "delete") {
        await deleteInvoice(invoiceId);
    }

    if (action === "download") {
        await downloadInvoicePDF(invoiceId);
    }

    if (action === "share") {
        await shareInvoice(invoiceId);
    }
});

async function getInvoice(invoiceId) {
    const response = await fetch(`/invoices/${invoiceId}`, {
        headers: {
            Authorization: `Bearer ${token}`
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Could not fetch invoice.");
    }

    return data.invoice;
}

async function editInvoice(invoiceId) {
    try {
        const invoice = await getInvoice(invoiceId);

        // Open your existing modal.
        document.getElementById("invoice-modal").hidden = false;
        document.body.classList.add("modal-open");

        // Populate existing form fields.
        document.getElementById("invoice-client").value =
            String(invoice.clientId);

        document.getElementById("invoice-project").value =
            String(invoice.projectId);

        document.getElementById("invoice-number").value =
            invoice.invoiceNumber || "";

        document.getElementById("invoice-amount").value =
            invoice.amount;

        document.getElementById("invoice-due-date").value =
            invoice.dueDate
                ? new Date(invoice.dueDate).toISOString().slice(0, 10)
                : "";

        document.getElementById("invoice-notes").value =
            invoice.notes || "";

        // Mark the form as editing an existing invoice.
        document.getElementById("invoice-form").dataset.editingId =
            invoiceId;

        const submitButton =
            document.getElementById("invoice-form-submit");

        submitButton.textContent = "Save Changes";

    } catch (error) {
        console.error("Edit invoice error:", error);
        alert(error.message);
    }
}

async function deleteInvoice(invoiceId) {
    if (!confirm("Are you sure you want to delete this invoice?")) {
        return;
    }

    try {
        const response = await fetch(`/invoices/${invoiceId}`, {
            method: "DELETE",
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Could not delete invoice.");
        }

        alert("Invoice deleted successfully.");
        await loadInvoices();

    } catch (error) {
        console.error("Delete invoice error:", error);
        alert(error.message);
    }
}

async function downloadInvoicePDF(invoiceId) {
    try {
        const invoice = await getInvoice(invoiceId);

        const clientId = invoice.clientId?._id || invoice.clientId;
        const projectId = invoice.projectId?._id || invoice.projectId;

        const clientName =
            document.querySelector(
                `[data-invoice-client="${invoiceId}"]`
            )?.textContent || String(clientId);

        const projectName =
            document.querySelector(
                `[data-invoice-project="${invoiceId}"]`
            )?.textContent || String(projectId);

        const printWindow = window.open("", "_blank");

        if (!printWindow) {
            throw new Error("Allow pop-ups to download the invoice PDF.");
        }

        printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>${escapeHTML(invoice.invoiceNumber)}</title>
                <style>
                    body {
                        font-family: Arial, sans-serif;
                        padding: 40px;
                        color: #222;
                    }
                    h1 { color: #166534; }
                    .number { color: #666; }
                    .amount {
                        margin-top: 28px;
                        font-size: 24px;
                        font-weight: bold;
                    }
                    .details {
                        margin-top: 32px;
                        line-height: 2;
                    }
                    .notes {
                        margin-top: 24px;
                        white-space: pre-wrap;
                    }
                </style>
            </head>
            <body>
                <h1>INVOICE</h1>
                <p class="number">
                    ${escapeHTML(invoice.invoiceNumber || "")}
                </p>
                <div class="details">
                    <strong>Client:</strong> ${escapeHTML(clientName)}<br>
                    <strong>Project:</strong> ${escapeHTML(projectName)}<br>
                    <strong>Due date:</strong> ${invoice.dueDate
                ? escapeHTML(new Date(invoice.dueDate)
                    .toLocaleDateString("en-IN"))
                : "—"
            }<br>
                    <strong>Status:</strong> ${escapeHTML(invoice.status || "draft")}
                </div>
                <p class="amount">
                    Amount: ₹${Number(invoice.amount || 0)
                .toLocaleString("en-IN")}
                </p>
                <div class="notes">${escapeHTML(invoice.notes || "")}</div>
                <script>
                    window.onload = () => window.print();
                <\/script>
            </body>
            </html>
        `);

        printWindow.document.close();

    } catch (error) {
        console.error("Download invoice error:", error);
        alert(error.message);
    }
}

async function shareInvoice(invoiceId) {
    try {
        const invoice = await getInvoice(invoiceId);

        const shareText =
            `Invoice: ${invoice.invoiceNumber}\n` +
            `Amount: ₹${Number(invoice.amount).toLocaleString("en-IN")}\n` +
            `Status: ${invoice.status}\n` +
            `Due date: ${invoice.dueDate
                ? new Date(invoice.dueDate).toLocaleDateString("en-IN")
                : "—"}`;

        if (navigator.share) {
            await navigator.share({
                title: `Invoice ${invoice.invoiceNumber}`,
                text: shareText
            });
        } else if (navigator.clipboard) {
            await navigator.clipboard.writeText(shareText);
            alert("Invoice summary copied. You can now share it.");
        } else {
            prompt("Copy this invoice summary:", shareText);
        }

    } catch (error) {
        if (error.name !== "AbortError") {
            console.error("Share invoice error:", error);
            alert(error.message || "Could not share invoice.");
        }
    }
}



function resetInvoiceForm() {
    const form = document.getElementById("invoice-form");
    const submitButton = document.getElementById("invoice-form-submit");
    const message = document.getElementById("invoice-form-message");

    // Clear all form fields
    form.reset();

    // Remove edit mode
    delete form.dataset.editingId;

    // Restore create mode
    submitButton.textContent = "Create Invoice";

    // Clear old messages
    if (message) {
        message.textContent = "";
    }
}




const agencyGstinInput = document.getElementById("agency-gstin");
const clientGstinInput = document.getElementById("client-gstin");
const clientGstinGroup = document.getElementById("client-gstin-group");

const agencyGstinMessage = document.getElementById("agency-gstin-message");
const clientGstinMessage = document.getElementById("client-gstin-message");

function isValidGSTIN(value) {
    // Basic GSTIN format validation, not registration verification.
    return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
        .test(value);
}

agencyGstinInput.addEventListener("input", () => {
    const gstin = agencyGstinInput.value.trim().toUpperCase();

    agencyGstinInput.value = gstin;
    agencyGstinMessage.textContent = "";

    if (!gstin) {
        clientGstinGroup.hidden = true;
        clientGstinInput.value = "";
        clientGstinMessage.textContent = "";
        return;
    }

    if (!isValidGSTIN(gstin)) {
        clientGstinGroup.hidden = true;
        clientGstinInput.value = "";
        agencyGstinMessage.textContent =
            "Enter a valid 15-character GSTIN to continue.";
        return;
    }

    agencyGstinMessage.textContent = "GSTIN format looks valid.";
    clientGstinGroup.hidden = false;
});

clientGstinInput.addEventListener("input", () => {
    const gstin = clientGstinInput.value.trim().toUpperCase();

    clientGstinInput.value = gstin;
    clientGstinMessage.textContent = "";

    if (!gstin) return;

    if (!isValidGSTIN(gstin)) {
        clientGstinMessage.textContent =
            "Enter a valid 15-character GSTIN.";
    } else {
        clientGstinMessage.textContent = "GSTIN format looks valid.";
    }
});

const addStaffPaymentBtn = document.getElementById("add-staff-payment-btn")
const paymentStaffSelect = document.getElementById("payment-staff");

async function loadPaymentStaff() {
    try {
        const token = sessionStorage.getItem("crmToken");

        const response = await fetch("/users/team", {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (!response.ok) {
            throw new Error("Could not load staff members.");
        }

        const staff = await response.json();

        paymentStaffSelect.innerHTML =
            '<option value="">Select staff member</option>';

        staff.forEach(member => {
            const option = document.createElement("option");

            option.value = member._id;
            option.textContent = member.designation
                ? `${member.name} — ${member.designation}`
                : member.name;

            paymentStaffSelect.appendChild(option);
        });

    } catch (error) {
        console.error("Staff loading error:", error);

        paymentStaffSelect.innerHTML =
            '<option value="">Unable to load staff</option>';
    }
}

addStaffPaymentBtn.addEventListener("click", loadPaymentStaff);



// ================================
// INITIALIZATION
// ================================
async function initCreateInvoicePage() {
    await loadCurrentUser();
    await loadClients();
    await loadProjects();
    resetInvoiceForm()
}

initCreateInvoicePage();
