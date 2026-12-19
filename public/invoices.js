(function () {
    const {
        escapeHTML,
        formatCurrency,
        formatDate,
        formatStatus,
        showToast,
        confirmDialog,
        apiRequest,
        initShell
    } = window.CRM;

    let currentRole = "";
    let allProjects = [];
    let allInvoices = [];
    let allClientPayments = [];
    let allStaffPayments = [];
    let agencyProfile = null;
    let invoiceClientMap = new Map();
    let invoiceProjectMap = new Map();
    let activePaymentInvoiceId = null;

    const invoiceTableBody = document.getElementById("invoice-table-body");
    const invoiceMessage = document.getElementById("invoice-message");
    const invoiceCount = document.getElementById("invoice-count");

    const invoiceForm = document.getElementById("invoice-form");
    const clientSelect = document.getElementById("invoice-client");
    const projectSelect = document.getElementById("invoice-project");
    const invoiceNumberInput = document.getElementById("invoice-number");
    const amountInput = document.getElementById("invoice-amount");
    const dueDateInput = document.getElementById("invoice-due-date");
    const notesInput = document.getElementById("invoice-notes");
    const messageBox = document.getElementById("invoice-form-message");
    const submitButton = document.getElementById("invoice-form-submit");

    const agencyGstinInput = document.getElementById("agency-gstin");
    const clientGstinInput = document.getElementById("client-gstin");
    const clientGstinGroup = document.getElementById("client-gstin-group");
    const agencyGstinMessage = document.getElementById("agency-gstin-message");
    const clientGstinMessage = document.getElementById("client-gstin-message");

    const invoiceModal = document.getElementById("invoice-modal");
    const openInvoiceModal = document.getElementById("open-invoice-modal");
    const closeInvoiceModal = document.getElementById("close-invoice-modal");
    const cancelInvoiceModal = document.getElementById("cancel-invoice-modal");

    const cpModal = document.getElementById("client-payment-modal");
    const cpForm = document.getElementById("client-payment-form");
    const cpHistoryBody = document.getElementById("cp-history-body");

    const staffPaymentTableBody = document.getElementById("staff-payment-table-body");
    const staffPaymentMessage = document.getElementById("staff-payment-message");
    const staffPaymentForm = document.getElementById("staff-payment-form");
    const staffPaymentModal = document.getElementById("staff-payment-modal");
    const paymentStaffSelect = document.getElementById("payment-staff");
    const staffSearchInput = document.getElementById("staff-payment-search");
    const staffStatusFilter = document.getElementById("staff-payment-status");

    if (invoiceNumberInput) {
        invoiceNumberInput.readOnly = true;
        invoiceNumberInput.placeholder = "Generated automatically";
    }

    function isValidGSTIN(value) {
        return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value);
    }

    function syncGstinVisibility() {
        const gstin = (agencyGstinInput.value || "").trim().toUpperCase();
        agencyGstinInput.value = gstin;
        agencyGstinMessage.textContent = "";

        if (!gstin) {
            clientGstinGroup.hidden = true;
            clientGstinMessage.textContent = "";
            return;
        }
        if (!isValidGSTIN(gstin)) {
            clientGstinGroup.hidden = true;
            agencyGstinMessage.textContent = "Enter a valid 15-character GSTIN to continue.";
            return;
        }
        agencyGstinMessage.textContent = "GSTIN format looks valid.";
        clientGstinGroup.hidden = false;
    }

    agencyGstinInput?.addEventListener("input", syncGstinVisibility);
    clientGstinInput?.addEventListener("input", () => {
        const gstin = clientGstinInput.value.trim().toUpperCase();
        clientGstinInput.value = gstin;
        if (!gstin) {
            clientGstinMessage.textContent = "";
        } else {
            clientGstinMessage.textContent = isValidGSTIN(gstin)
                ? "GSTIN format looks valid."
                : "Enter a valid 15-character GSTIN.";
        }
    });

    function showMessage(message, type = "success") {
        if (!messageBox) return;
        messageBox.textContent = message;
        messageBox.className = `form-message ${type}`;
        messageBox.style.display = "block";
    }

    async function loadAgencyProfile() {
        try {
            const data = await apiRequest("/agency-settings");
            agencyProfile = data.agency || null;
        } catch {
            agencyProfile = null;
        }
    }

    // ---------- CLIENT INVOICES ----------
    async function loadInvoices() {
        invoiceMessage.textContent = "Loading invoices...";
        invoiceTableBody.innerHTML = "";

        try {
            const invoiceData = await apiRequest("/invoices");
            allInvoices = invoiceData.invoices || [];

            const canLoadClients = ["admin", "manager"].includes(currentRole);
            const [clientData, projectData, paymentData] = await Promise.all([
                canLoadClients ? apiRequest("/client").catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
                apiRequest("/projects").catch(() => []),
                apiRequest("/payments").catch(() => ({ payments: [] }))
            ]);

            const clients = Array.isArray(clientData) ? clientData : clientData.data || [];
            const projects = Array.isArray(projectData) ? projectData : projectData.projects || [];
            allClientPayments = paymentData.payments || [];

            invoiceClientMap = new Map(clients.map(c => [String(c._id), c.name || c.company || "Unnamed"]));
            invoiceProjectMap = new Map(projects.map(p => [String(p._id), p.name || "Untitled Project"]));
            projects.forEach(p => {
                if (p.clientId && p.clientName && !invoiceClientMap.has(String(p.clientId))) {
                    invoiceClientMap.set(String(p.clientId), p.clientName);
                }
            });

            invoiceCount.textContent = `${allInvoices.length} invoice${allInvoices.length === 1 ? "" : "s"}`;

            const paidCount = allInvoices.filter(inv => inv.status === "paid").length;
            const outstandingPaise = allInvoices
                .filter(inv => !["paid", "cancelled"].includes(inv.status))
                .reduce((sum, inv) => {
                    const remaining = inv.remainingAmount !== undefined ? inv.remainingAmount : inv.amount;
                    return sum + Math.round(Number(remaining || 0) * 100);
                }, 0);

            document.getElementById("summary-total").textContent = allInvoices.length;
            document.getElementById("summary-paid").textContent = paidCount;
            document.getElementById("summary-outstanding").textContent = formatCurrency(outstandingPaise / 100);

            if (!allInvoices.length) {
                invoiceMessage.textContent = "No invoices found.";
                return;
            }

            const canEdit = ["admin", "manager"].includes(currentRole);
            const canDelete = currentRole === "admin";

            allInvoices.forEach(invoice => {
                const row = document.createElement("tr");
                const clientId = invoice.clientId?._id || invoice.clientId;
                const projectId = invoice.projectId?._id || invoice.projectId;
                const clientName = invoiceClientMap.get(String(clientId)) || "Client not found";
                const projectName = invoiceProjectMap.get(String(projectId)) || "Project not found";
                const status = (invoice.status || "draft").toLowerCase();
                const amount = Number(invoice.amount || 0);
                const paid = Number(invoice.totalPaid || 0);
                const pct = amount > 0 ? Math.min(100, Math.round((paid / amount) * 100)) : 0;

                row.innerHTML = `
                    <td>
                        <strong>${escapeHTML(invoice.invoiceNumber || "—")}</strong>
                        ${invoice.agencyGstin ? `<small class="sub-meta">GST</small>` : ""}
                    </td>
                    <td data-invoice-client="${escapeHTML(invoice._id)}">${escapeHTML(clientName)}</td>
                    <td data-invoice-project="${escapeHTML(invoice._id)}">
                        <a class="table-link" href="/project-details.html?id=${encodeURIComponent(String(projectId))}">${escapeHTML(projectName)}</a>
                    </td>
                    <td>
                        <div><strong>${formatCurrency(amount)}</strong></div>
                        <div class="mini-progress" title="${pct}% paid">
                            <span style="width:${pct}%"></span>
                        </div>
                        <small class="sub-meta">${formatCurrency(paid)} paid</small>
                    </td>
                    <td>${formatDate(invoice.dueDate)}</td>
                    <td>
                        ${canEdit ? `
                            <select class="inline-status-select invoice-status-select status-${escapeHTML(status)}" data-id="${escapeHTML(invoice._id)}" aria-label="Invoice status">
                                <option value="draft" ${status === "draft" ? "selected" : ""}>Draft</option>
                                <option value="sent" ${status === "sent" ? "selected" : ""}>Sent</option>
                                <option value="overdue" ${status === "overdue" ? "selected" : ""}>Overdue</option>
                                <option value="paid" ${status === "paid" ? "selected" : ""}>Paid</option>
                                <option value="cancelled" ${status === "cancelled" ? "selected" : ""}>Cancelled</option>
                            </select>
                        ` : `<span class="invoice-status status-${escapeHTML(status)}">${escapeHTML(formatStatus(status))}</span>`}
                    </td>
                    <td>
                        <div class="invoice-actions">
                            <button type="button" class="invoice-action-btn" data-action="payments" data-id="${escapeHTML(invoice._id)}">Payments</button>
                            ${canEdit ? `<button type="button" class="invoice-action-btn" data-action="edit" data-id="${escapeHTML(invoice._id)}">Edit</button>` : ""}
                            <button type="button" class="invoice-action-btn" data-action="download" data-id="${escapeHTML(invoice._id)}">PDF</button>
                            <button type="button" class="invoice-action-btn" data-action="share" data-id="${escapeHTML(invoice._id)}">Share</button>
                            ${canDelete ? `<button type="button" class="invoice-action-btn invoice-delete-btn" data-action="delete" data-id="${escapeHTML(invoice._id)}">Delete</button>` : ""}
                        </div>
                    </td>
                `;

                invoiceTableBody.appendChild(row);
            });

            invoiceMessage.textContent = "";
        } catch (error) {
            invoiceMessage.textContent = error.message;
        }
    }

    async function loadClients() {
        try {
            clientSelect.innerHTML = '<option value="">Loading clients...</option>';
            const data = await apiRequest("/client?limit=50");
            const clients = Array.isArray(data) ? data : data.data || [];
            clientSelect.innerHTML = '<option value="">Select a client</option>';
            clients.forEach(c => {
                const option = document.createElement("option");
                option.value = c._id;
                option.textContent = `${c.name || "Unnamed"}${c.company ? " — " + c.company : ""}`;
                clientSelect.appendChild(option);
            });
        } catch (error) {
            clientSelect.innerHTML = '<option value="">Failed to load clients</option>';
            showToast(error.message, "error");
        }
    }

    async function loadProjects() {
        try {
            const data = await apiRequest("/projects");
            allProjects = Array.isArray(data) ? data : data.projects || [];
            projectSelect.innerHTML = '<option value="">Select a project</option>';
            projectSelect.disabled = true;
        } catch (error) {
            showToast(error.message, "error");
        }
    }

    function filterProjectsByClient() {
        const selectedClientId = clientSelect.value;
        projectSelect.innerHTML = '<option value="">Select a project</option>';
        if (!selectedClientId) {
            projectSelect.disabled = true;
            return;
        }

        const filtered = allProjects.filter(p => String(p.clientId?._id || p.clientId) === String(selectedClientId));
        filtered.forEach(p => {
            const opt = document.createElement("option");
            opt.value = p._id;
            opt.textContent = p.name || "Untitled Project";
            projectSelect.appendChild(opt);
        });
        projectSelect.disabled = filtered.length === 0;
        if (!filtered.length) {
            projectSelect.innerHTML = '<option value="">No projects for this client</option>';
        }
    }

    clientSelect?.addEventListener("change", filterProjectsByClient);

    function showInvoiceModal() {
        resetInvoiceForm();
        if (agencyProfile?.gstin && !agencyGstinInput.value) {
            agencyGstinInput.value = agencyProfile.gstin;
            syncGstinVisibility();
        }
        invoiceModal.hidden = false;
        document.body.classList.add("modal-open");
        clientSelect.focus();
    }

    function hideInvoiceModal() {
        resetInvoiceForm();
        invoiceModal.hidden = true;
        document.body.classList.remove("modal-open");
    }

    function resetInvoiceForm() {
        invoiceForm.reset();
        delete invoiceForm.dataset.editingId;
        clientSelect.disabled = false;
        projectSelect.disabled = true;
        projectSelect.innerHTML = '<option value="">Select a client first</option>';
        document.getElementById("invoice-modal-title").textContent = "Create Invoice";
        submitButton.textContent = "Create Invoice";
        agencyGstinMessage.textContent = "";
        clientGstinMessage.textContent = "";
        clientGstinGroup.hidden = true;
        if (messageBox) messageBox.style.display = "none";
    }

    openInvoiceModal?.addEventListener("click", showInvoiceModal);
    closeInvoiceModal?.addEventListener("click", hideInvoiceModal);
    cancelInvoiceModal?.addEventListener("click", hideInvoiceModal);
    document.getElementById("invoice-modal-backdrop")?.addEventListener("click", hideInvoiceModal);

    invoiceForm?.addEventListener("submit", async event => {
        event.preventDefault();
        const editingId = invoiceForm.dataset.editingId;
        const isEditing = Boolean(editingId);

        const clientId = clientSelect.value;
        const projectId = projectSelect.value;
        const amount = Number(amountInput.value);
        const dueDate = dueDateInput.value;
        const notes = notesInput.value.trim();
        const agencyGstin = agencyGstinInput.value.trim().toUpperCase();
        const clientGstin = agencyGstin ? clientGstinInput.value.trim().toUpperCase() : "";

        if (!amount || !dueDate || (!isEditing && (!clientId || !projectId))) {
            showMessage("Please fill in all required fields.", "error");
            return;
        }
        if (agencyGstin && !isValidGSTIN(agencyGstin)) {
            showMessage("Agency GSTIN must be a valid 15-character GSTIN.", "error");
            return;
        }
        if (clientGstin && !isValidGSTIN(clientGstin)) {
            showMessage("Client GSTIN must be a valid 15-character GSTIN.", "error");
            return;
        }

        const payload = isEditing
            ? { amount, dueDate, notes, agencyGstin, clientGstin }
            : { clientId, projectId, amount, dueDate, notes, agencyGstin, clientGstin };

        try {
            submitButton.disabled = true;
            submitButton.textContent = isEditing ? "Saving..." : "Creating...";
            await apiRequest(isEditing ? `/invoices/${encodeURIComponent(editingId)}` : "/invoices", {
                method: isEditing ? "PATCH" : "POST",
                body: JSON.stringify(payload)
            });
            showToast(isEditing ? "Invoice updated." : "Invoice created.", "success");
            hideInvoiceModal();
            await loadInvoices();
        } catch (error) {
            showMessage(error.message, "error");
        } finally {
            submitButton.disabled = false;
            submitButton.textContent = invoiceForm.dataset.editingId ? "Save Changes" : "Create Invoice";
        }
    });

    // Inline status update
    invoiceTableBody.addEventListener("change", async event => {
        const select = event.target.closest(".invoice-status-select");
        if (!select) return;
        try {
            await apiRequest(`/invoices/${encodeURIComponent(select.dataset.id)}`, {
                method: "PATCH",
                body: JSON.stringify({ status: select.value })
            });
            showToast("Invoice status updated.", "success");
            await loadInvoices();
        } catch (error) {
            showToast(error.message, "error");
            await loadInvoices();
        }
    });

    // Table actions
    document.getElementById("invoice-table").addEventListener("click", async event => {
        const btn = event.target.closest("[data-action][data-id]");
        if (!btn) return;
        const { action, id } = btn.dataset;
        if (action === "edit") await editInvoice(id);
        if (action === "delete") await deleteInvoice(id);
        if (action === "download") await downloadInvoicePDF(id);
        if (action === "share") await shareInvoice(id);
        if (action === "payments") openClientPaymentsModal(id);
    });

    async function editInvoice(invoiceId) {
        try {
            const { invoice } = await apiRequest(`/invoices/${encodeURIComponent(invoiceId)}`);
            resetInvoiceForm();
            invoiceModal.hidden = false;
            document.body.classList.add("modal-open");

            clientSelect.value = String(invoice.clientId);
            filterProjectsByClient();
            projectSelect.value = String(invoice.projectId);
            clientSelect.disabled = true;
            projectSelect.disabled = true;

            invoiceNumberInput.value = invoice.invoiceNumber || "";
            amountInput.value = invoice.amount;
            dueDateInput.value = invoice.dueDate ? new Date(invoice.dueDate).toISOString().slice(0, 10) : "";
            notesInput.value = invoice.notes || "";
            agencyGstinInput.value = invoice.agencyGstin || "";
            clientGstinInput.value = invoice.clientGstin || "";
            syncGstinVisibility();

            invoiceForm.dataset.editingId = invoiceId;
            document.getElementById("invoice-modal-title").textContent = `Edit ${invoice.invoiceNumber}`;
            submitButton.textContent = "Save Changes";
        } catch (error) {
            showToast(error.message, "error");
        }
    }

    async function deleteInvoice(invoiceId) {
        const ok = await confirmDialog({
            title: "Delete Invoice",
            message: "Delete this invoice permanently? This cannot be undone.",
            confirmText: "Delete Invoice"
        });
        if (!ok) return;
        try {
            await apiRequest(`/invoices/${encodeURIComponent(invoiceId)}`, { method: "DELETE" });
            showToast("Invoice deleted.", "success");
            await loadInvoices();
        } catch (error) {
            showToast(error.message, "error");
        }
    }

    async function downloadInvoicePDF(invoiceId) {
        try {
            const { invoice } = await apiRequest(`/invoices/${encodeURIComponent(invoiceId)}`);
            const clientName = invoiceClientMap.get(String(invoice.clientId)) || "Client";
            const projectName = invoiceProjectMap.get(String(invoice.projectId)) || "Project";
            const paid = allClientPayments
                .filter(p => String(p.invoiceId) === String(invoice._id))
                .reduce((sum, p) => sum + Number(p.amount || 0), 0);
            const remaining = Math.max(0, Number(invoice.amount || 0) - paid);

            const printWindow = window.open("", "_blank");
            if (!printWindow) {
                throw new Error("Allow pop-ups to export the invoice PDF.");
            }

            const agencyName = agencyProfile?.name || "CreativeFlow CRM";
            printWindow.document.write(`
                <!DOCTYPE html>
                <html>
                <head>
                    <title>${escapeHTML(invoice.invoiceNumber)}</title>
                    <style>
                        body { font-family: Arial, sans-serif; padding: 40px; color: #1f2937; max-width: 760px; margin: auto; }
                        .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #166534; padding-bottom: 20px; }
                        .agency h2 { margin: 0 0 6px; color: #166534; }
                        .agency p { margin: 2px 0; font-size: 13px; color: #4b5563; white-space: pre-line; }
                        .logo { max-height: 52px; margin-bottom: 8px; }
                        .inv-meta { text-align: right; }
                        .inv-meta h1 { margin: 0; font-size: 26px; letter-spacing: 1px; }
                        .grid { display: flex; justify-content: space-between; margin: 28px 0; font-size: 14px; line-height: 1.7; }
                        table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                        th, td { border: 1px solid #d1d5db; padding: 12px; text-align: left; }
                        th { background: #f3f4f6; }
                        .totals { margin-top: 20px; text-align: right; font-size: 15px; line-height: 1.9; }
                        .notes { margin-top: 28px; padding: 14px; background: #f9fafb; border-left: 3px solid #166534; white-space: pre-wrap; font-size: 13px; }
                    </style>
                </head>
                <body>
                    <div class="top">
                        <div class="agency">
                            ${agencyProfile?.logo ? `<img class="logo" src="${escapeHTML(agencyProfile.logo)}" alt="Logo">` : ""}
                            <h2>${escapeHTML(agencyName)}</h2>
                            ${agencyProfile?.businessAddress ? `<p>${escapeHTML(agencyProfile.businessAddress)}</p>` : ""}
                            ${agencyProfile?.phone ? `<p>${escapeHTML(agencyProfile.phone)}${agencyProfile?.email ? " · " + escapeHTML(agencyProfile.email) : ""}</p>` : ""}
                            ${invoice.agencyGstin ? `<p><strong>GSTIN:</strong> ${escapeHTML(invoice.agencyGstin)}</p>` : ""}
                        </div>
                        <div class="inv-meta">
                            <h1>INVOICE</h1>
                            <p><strong>${escapeHTML(invoice.invoiceNumber)}</strong></p>
                            <p>Status: ${escapeHTML(formatStatus(invoice.status))}</p>
                            <p>Due: ${escapeHTML(formatDate(invoice.dueDate))}</p>
                        </div>
                    </div>
                    <div class="grid">
                        <div>
                            <strong>Bill To</strong><br>
                            ${escapeHTML(clientName)}<br>
                            ${invoice.clientGstin ? `GSTIN: ${escapeHTML(invoice.clientGstin)}` : ""}
                        </div>
                        <div style="text-align:right">
                            <strong>Project</strong><br>
                            ${escapeHTML(projectName)}
                        </div>
                    </div>
                    <table>
                        <thead><tr><th>Description</th><th style="text-align:right">Amount</th></tr></thead>
                        <tbody><tr><td>${escapeHTML(projectName)} — Agency Services</td><td style="text-align:right">${escapeHTML(formatCurrency(invoice.amount))}</td></tr></tbody>
                    </table>
                    <div class="totals">
                        <div>Total: <strong>${escapeHTML(formatCurrency(invoice.amount))}</strong></div>
                        <div>Paid: ${escapeHTML(formatCurrency(paid))}</div>
                        <div>Balance Due: <strong>${escapeHTML(formatCurrency(remaining))}</strong></div>
                    </div>
                    ${invoice.notes ? `<div class="notes"><strong>Notes:</strong>\n${escapeHTML(invoice.notes)}</div>` : ""}
                    <script>window.onload = () => window.print();<\/script>
                </body>
                </html>
            `);
            printWindow.document.close();
        } catch (error) {
            showToast(error.message, "error");
        }
    }

    async function shareInvoice(invoiceId) {
        try {
            const { invoice } = await apiRequest(`/invoices/${encodeURIComponent(invoiceId)}`);
            const shareText =
                `Invoice: ${invoice.invoiceNumber}\n` +
                `Amount: ${formatCurrency(invoice.amount)}\n` +
                `Status: ${formatStatus(invoice.status)}\n` +
                `Due date: ${formatDate(invoice.dueDate)}`;

            if (navigator.share) {
                await navigator.share({ title: `Invoice ${invoice.invoiceNumber}`, text: shareText });
            } else if (navigator.clipboard) {
                await navigator.clipboard.writeText(shareText);
                showToast("Invoice summary copied to clipboard.", "success");
            }
        } catch (error) {
            if (error.name !== "AbortError") showToast(error.message, "error");
        }
    }

    // ---------- CLIENT PAYMENTS MODAL ----------
    function openClientPaymentsModal(invoiceId) {
        const invoice = allInvoices.find(i => String(i._id) === String(invoiceId));
        if (!invoice) return;

        activePaymentInvoiceId = invoiceId;
        const canRecord = ["admin", "manager"].includes(currentRole) && !["cancelled", "draft"].includes(invoice.status);
        const payments = allClientPayments.filter(p => String(p.invoiceId) === String(invoiceId));
        const totalPaid = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const remaining = Math.max(0, Number(invoice.amount || 0) - totalPaid);

        document.getElementById("cp-modal-title").textContent = `Payments · ${invoice.invoiceNumber}`;
        document.getElementById("cp-modal-subtitle").textContent = `Status: ${formatStatus(invoice.status)}`;
        document.getElementById("cp-total").textContent = formatCurrency(invoice.amount);
        document.getElementById("cp-paid").textContent = formatCurrency(totalPaid);
        document.getElementById("cp-remaining").textContent = formatCurrency(remaining);

        cpForm.hidden = !canRecord || remaining <= 0;
        if (canRecord && remaining > 0) {
            document.getElementById("cp-amount").value = remaining.toFixed(2);
            document.getElementById("cp-date").value = new Date().toISOString().slice(0, 10);
        }

        const isAdmin = currentRole === "admin";
        if (!payments.length) {
            cpHistoryBody.innerHTML = '<tr><td colspan="5" class="muted-text">No payments recorded yet.</td></tr>';
        } else {
            cpHistoryBody.innerHTML = payments.map(p => `
                <tr>
                    <td>${formatDate(p.paymentDate)}</td>
                    <td>${escapeHTML(formatStatus(p.paymentMethod))}</td>
                    <td>${escapeHTML(p.transactionId || "—")}</td>
                    <td><strong>${formatCurrency(p.amount)}</strong></td>
                    <td>${isAdmin ? `<button type="button" class="btn-sm btn-danger-sm" data-action="delete-client-payment" data-id="${escapeHTML(p._id)}">Delete</button>` : "—"}</td>
                </tr>
            `).join("");
        }

        cpModal.hidden = false;
    }

    document.getElementById("close-client-payment-modal")?.addEventListener("click", () => {
        cpModal.hidden = true;
        activePaymentInvoiceId = null;
    });

    cpModal?.addEventListener("click", e => {
        if (e.target === cpModal) {
            cpModal.hidden = true;
            activePaymentInvoiceId = null;
        }
    });

    cpForm?.addEventListener("submit", async event => {
        event.preventDefault();
        if (!activePaymentInvoiceId) return;

        const payload = {
            invoiceId: activePaymentInvoiceId,
            amount: Number(document.getElementById("cp-amount").value),
            paymentMethod: document.getElementById("cp-method").value,
            transactionId: document.getElementById("cp-txn").value.trim(),
            paymentDate: document.getElementById("cp-date").value || undefined,
            notes: document.getElementById("cp-notes").value.trim()
        };

        try {
            await apiRequest("/payments", { method: "POST", body: JSON.stringify(payload) });
            showToast("Payment recorded!", "success");
            cpForm.reset();
            await loadInvoices();
            openClientPaymentsModal(activePaymentInvoiceId);
        } catch (error) {
            showToast(error.message, "error");
        }
    });

    cpHistoryBody?.addEventListener("click", async event => {
        const btn = event.target.closest('[data-action="delete-client-payment"]');
        if (!btn) return;
        const ok = await confirmDialog({
            title: "Delete Payment",
            message: "Delete this payment record? The invoice status will recalculate automatically.",
            confirmText: "Delete"
        });
        if (!ok) return;
        try {
            await apiRequest(`/payments/${encodeURIComponent(btn.dataset.id)}`, { method: "DELETE" });
            showToast("Payment deleted.", "success");
            await loadInvoices();
            if (activePaymentInvoiceId) openClientPaymentsModal(activePaymentInvoiceId);
        } catch (error) {
            showToast(error.message, "error");
        }
    });

    // ---------- STAFF PAYMENTS ----------
    async function loadPaymentStaff() {
        if (!["admin", "manager"].includes(currentRole)) return;
        try {
            const staff = await apiRequest("/users/team");
            paymentStaffSelect.innerHTML = '<option value="">Select staff member</option>' +
                staff.map(m => `<option value="${escapeHTML(m._id)}">${escapeHTML(m.designation ? `${m.name} — ${m.designation}` : m.name)}</option>`).join("");
        } catch (error) {
            paymentStaffSelect.innerHTML = '<option value="">Unable to load staff</option>';
            showToast(error.message, "error");
        }
    }

    async function loadStaffPayments() {
        if (!["admin", "manager"].includes(currentRole)) return;
        try {
            const data = await apiRequest("/staff-payments");
            allStaffPayments = data.payments || [];
            document.getElementById("staff-total-payable").textContent = formatCurrency(data.summary?.totalPayable || 0);
            document.getElementById("staff-total-paid").textContent = formatCurrency(data.summary?.totalPaid || 0);
            document.getElementById("staff-total-pending").textContent = formatCurrency(data.summary?.totalPending || 0);
            renderStaffPayments();
        } catch (error) {
            staffPaymentMessage.textContent = error.message;
        }
    }

    function renderStaffPayments() {
        const q = (staffSearchInput?.value || "").trim().toLowerCase();
        const statusFilter = staffStatusFilter?.value || "";

        const filtered = allStaffPayments.filter(p => {
            const matchesQ = !q ||
                (p.staffName || "").toLowerCase().includes(q) ||
                (p.projectName || "").toLowerCase().includes(q) ||
                (p.period || "").toLowerCase().includes(q);
            const matchesS = !statusFilter || p.status === statusFilter;
            return matchesQ && matchesS;
        });

        if (!filtered.length) {
            staffPaymentTableBody.innerHTML = '<tr><td colspan="7" class="muted-text">No staff payments recorded yet.</td></tr>';
            return;
        }

        const isAdmin = currentRole === "admin";
        staffPaymentTableBody.innerHTML = filtered.map(p => `
            <tr>
                <td>
                    <strong>${escapeHTML(p.staffName)}</strong>
                    ${p.staffDesignation ? `<small class="sub-meta">${escapeHTML(p.staffDesignation)}</small>` : ""}
                </td>
                <td>${p.paymentType === "monthly" ? "Monthly Salary" : "Freelance / Project"}</td>
                <td>${escapeHTML(p.paymentType === "monthly" ? p.period : p.projectName)}</td>
                <td><strong>${formatCurrency(p.amount)}</strong></td>
                <td>${formatDate(p.dueDate)}</td>
                <td><span class="invoice-status status-${escapeHTML(p.status)}">${escapeHTML(formatStatus(p.status))}</span></td>
                <td>
                    <div class="invoice-actions">
                        ${p.status !== "paid" ? `<button type="button" class="invoice-action-btn" data-sp-action="mark-paid" data-id="${escapeHTML(p._id)}">Mark Paid</button>` : ""}
                        ${isAdmin ? `<button type="button" class="invoice-action-btn invoice-delete-btn" data-sp-action="delete" data-id="${escapeHTML(p._id)}">Delete</button>` : ""}
                    </div>
                </td>
            </tr>
        `).join("");
    }

    staffSearchInput?.addEventListener("input", renderStaffPayments);
    staffStatusFilter?.addEventListener("change", renderStaffPayments);
    // ---------- TABS & STAFF PAYMENT MODAL CONTROLS (moved out of inline HTML for CSP) ----------
    const paymentTabs = document.querySelectorAll(".payment-tab");
    const paymentSections = document.querySelectorAll(".payment-tab-content");

    paymentTabs.forEach(tab => {
        tab.addEventListener("click", () => {
            const target = tab.dataset.tab;
            paymentTabs.forEach(item => item.classList.toggle("active", item === tab));
            paymentSections.forEach(section => {
                section.hidden = section.id !== `${target}-section`;
            });
        });
    });

    const addStaffPaymentBtn = document.getElementById("add-staff-payment-btn");
    const closeStaffPaymentBtn = document.getElementById("close-staff-payment-modal");
    const cancelStaffPaymentBtn = document.getElementById("cancel-staff-payment");
    const paymentTypeSelect = document.getElementById("payment-type");
    const paymentPeriodGroup = document.getElementById("payment-period-group");
    const paymentProjectGroup = document.getElementById("payment-project-group");
    const paymentPeriodInput = document.getElementById("payment-period");
    const paymentProjectInput = document.getElementById("payment-project");
    const paymentStatusSelect = document.getElementById("payment-status");
    const paymentMethodGroup = document.getElementById("payment-method-group");

    function updatePaymentTypeFields() {
        const isMonthly = paymentTypeSelect.value === "monthly";
        paymentPeriodGroup.hidden = !isMonthly;
        paymentProjectGroup.hidden = isMonthly;
        paymentPeriodInput.required = isMonthly;
        paymentProjectInput.required = !isMonthly;
    }

    function updatePaymentMethodField() {
        paymentMethodGroup.hidden = paymentStatusSelect.value !== "paid";
    }

    function resetAndCloseStaffPaymentModal() {
        staffPaymentModal.hidden = true;
        staffPaymentForm.reset();
        updatePaymentTypeFields();
        updatePaymentMethodField();
        document.getElementById("staff-payment-form-message").textContent = "";
    }

    addStaffPaymentBtn?.addEventListener("click", () => {
        staffPaymentModal.hidden = false;
        loadPaymentStaff();
    });
    closeStaffPaymentBtn?.addEventListener("click", resetAndCloseStaffPaymentModal);
    cancelStaffPaymentBtn?.addEventListener("click", resetAndCloseStaffPaymentModal);
    staffPaymentModal?.addEventListener("click", e => {
        if (e.target === staffPaymentModal) resetAndCloseStaffPaymentModal();
    });
    paymentTypeSelect?.addEventListener("change", updatePaymentTypeFields);
    paymentStatusSelect?.addEventListener("change", updatePaymentMethodField);
    if (paymentTypeSelect) updatePaymentTypeFields();
    if (paymentStatusSelect) updatePaymentMethodField();

    staffPaymentForm?.addEventListener("submit", async event => {
        event.preventDefault();
        const paymentType = document.getElementById("payment-type").value;
        const status = document.getElementById("payment-status").value;
        const payload = {
            staffId: paymentStaffSelect.value,
            paymentType,
            amount: Number(document.getElementById("payment-amount").value),
            period: paymentType === "monthly" ? document.getElementById("payment-period").value : "",
            projectName: paymentType === "project" ? document.getElementById("payment-project").value.trim() : "",
            dueDate: document.getElementById("payment-due-date").value,
            status,
            paymentMethod: status === "paid" ? document.getElementById("payment-method").value : "",
            notes: document.getElementById("payment-notes").value.trim()
        };

        const msg = document.getElementById("staff-payment-form-message");
        try {
            await apiRequest("/staff-payments", { method: "POST", body: JSON.stringify(payload) });
            showToast("Staff payment saved.", "success");
            staffPaymentForm.reset();
            staffPaymentModal.hidden = true;
            msg.textContent = "";
            await loadStaffPayments();
        } catch (error) {
            msg.textContent = error.message;
        }
    });

    staffPaymentTableBody?.addEventListener("click", async event => {
        const btn = event.target.closest("[data-sp-action][data-id]");
        if (!btn) return;
        const { spAction, id } = btn.dataset;
        if (spAction === "mark-paid") {
            try {
                await apiRequest(`/staff-payments/${encodeURIComponent(id)}`, {
                    method: "PATCH",
                    body: JSON.stringify({ status: "paid", paymentMethod: "bank_transfer" })
                });
                showToast("Marked as paid.", "success");
                await loadStaffPayments();
            } catch (error) {
                showToast(error.message, "error");
            }
        }
        if (spAction === "delete") {
            const ok = await confirmDialog({
                title: "Delete Staff Payment",
                message: "Delete this staff payment record permanently?",
                confirmText: "Delete"
            });
            if (!ok) return;
            try {
                await apiRequest(`/staff-payments/${encodeURIComponent(id)}`, { method: "DELETE" });
                showToast("Staff payment deleted.", "success");
                await loadStaffPayments();
            } catch (error) {
                showToast(error.message, "error");
            }
        }
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            if (!invoiceModal.hidden) hideInvoiceModal();
            if (!cpModal.hidden) cpModal.hidden = true;
            if (!staffPaymentModal.hidden) resetAndCloseStaffPaymentModal();
        }
    });

    // ---------- INIT ----------
    async function init() {
        const user = await initShell({ active: "invoices" });
        if (!user) return;
        currentRole = user.role;

        const canManage = ["admin", "manager"].includes(currentRole);
        if (openInvoiceModal) openInvoiceModal.hidden = !canManage;
        const tabs = document.querySelector(".payment-tabs");
        if (tabs && !canManage) tabs.hidden = true;

        await loadAgencyProfile();
        if (canManage) {
            await Promise.all([loadClients(), loadProjects(), loadStaffPayments()]);
        }
        await loadInvoices();
        resetInvoiceForm();
    }

    init();
})();
