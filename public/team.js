
document.addEventListener("DOMContentLoaded", () => {
    const token = null; // auth uses httpOnly cookie via credentials: "same-origin"
    const role = sessionStorage.getItem("crmRole");

    const isAdmin = role === "admin";
    const canManageStaff = isAdmin || role === "manager";

    const tableBody = document.getElementById("team-table-body");
    const searchInput = document.getElementById("team-search");
    const employmentFilter = document.getElementById("employment-filter");
    const message = document.getElementById("team-message");

    const modal = document.getElementById("staff-modal");
    const form = document.getElementById("staff-form");
    const formMessage = document.getElementById("staff-form-message");

    const addButton = document.getElementById("add-staff-btn");
    const saveButton = document.getElementById("save-staff-btn");

    let staffMembers = [];
    let currentPage = 1;
    const pageSize = 8;

    // API helper (uses httpOnly cookie)
    async function apiRequest(url, options = {}) {
        const response = await fetch(url, {
            ...options,
            credentials: "same-origin",
            headers: {
                ...(options.body ? {
                    "Content-Type": "application/json"
                } : {}),
                ...options.headers
            }
        });

        if (response.status === 401) {
            sessionStorage.removeItem("crmToken");
            sessionStorage.removeItem("crmRole");
            window.location.replace("/");
            throw new Error("Your session has expired. Please log in again.");
        }

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(data.message || "Something went wrong.");
        }

        return data;
    }

    // Logout
    document.getElementById("logout-btn").addEventListener("click", async () => {
        try {
            await fetch("/logout", { method: "POST" });
        } catch {}
        sessionStorage.removeItem("crmToken");
        sessionStorage.removeItem("crmRole");
        window.location.replace("/");
    });

    // Only Admin can create staff with the current POST route
    if (!isAdmin) {
        addButton.hidden = true;
    }

    // Compensation is restricted to Admin and Manager
    document.querySelectorAll(".compensation-column").forEach(column => {
        column.hidden = !canManageStaff;
    });

    // Load staff
    async function loadStaff() {
        tableBody.innerHTML = `
            <tr>
                <td colspan="8">Loading team members...</td>
            </tr>
        `;

        message.textContent = "";

        try {
            const data = await apiRequest("/users/team");

            staffMembers = Array.isArray(data)
                ? data
                : data.team || data.users || data.data || [];

            // Do not display clients on this page
            staffMembers = staffMembers.filter(member =>
                ["admin", "manager", "team_member"].includes(member.role)
            );

            updateSummary();
            renderStaff();
        } catch (error) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="8">Unable to load team members.</td>
                </tr>
            `;

            message.textContent = error.message;
        }
    }

    // Summary cards
    function updateSummary() {
        document.getElementById("total-staff").textContent =
            staffMembers.length;

        document.getElementById("monthly-staff").textContent =
            staffMembers.filter(member =>
                member.employmentType === "monthly"
            ).length;

        document.getElementById("freelance-staff").textContent =
            staffMembers.filter(member =>
                member.employmentType === "freelance"
            ).length;
    }

    // Create safe table cells
    function createCell(value) {
        const cell = document.createElement("td");
        cell.textContent = value ?? "—";
        return cell;
    }

    // Render staff table
    function renderStaff() {
        const searchTerm = searchInput.value.trim().toLowerCase();
        const selectedEmployment = employmentFilter.value;

        const filteredStaff = staffMembers.filter(member => {
            const searchableText = [
                member.name,
                member.designation,
                member.email,
                member.phone,
                ...(Array.isArray(member.skills) ? member.skills : [])
            ].join(" ").toLowerCase();

            const matchesSearch = searchableText.includes(searchTerm);

            const matchesEmployment = !selectedEmployment ||
                member.employmentType === selectedEmployment;

            return matchesSearch && matchesEmployment;
        });

        const totalPages = Math.max(
            1,
            Math.ceil(filteredStaff.length / pageSize)
        );

        currentPage = Math.min(currentPage, totalPages);

        const startIndex = (currentPage - 1) * pageSize;
        const pageStaff = filteredStaff.slice(
            startIndex,
            startIndex + pageSize
        );

        tableBody.replaceChildren();

        if (pageStaff.length === 0) {
            const row = document.createElement("tr");
            const cell = createCell("No team members found.");
            cell.colSpan = 8;
            row.appendChild(cell);
            tableBody.appendChild(row);
        }

        pageStaff.forEach(member => {
            const row = document.createElement("tr");

            row.appendChild(createCell(member.name));

            const roleCell = document.createElement("td");
            if (isAdmin) {
                const roleSelect = document.createElement("select");
                roleSelect.className = "inline-status-select";
                roleSelect.setAttribute("aria-label", `Role for ${member.name}`);
                [["team_member", "Team Member"], ["manager", "Manager"], ["admin", "Admin"]].forEach(([val, label]) => {
                    const opt = document.createElement("option");
                    opt.value = val;
                    opt.textContent = label;
                    opt.selected = member.role === val;
                    roleSelect.appendChild(opt);
                });
                roleSelect.addEventListener("change", async () => {
                    try {
                        await apiRequest(`/users/${encodeURIComponent(member._id)}/role`, {
                            method: "PATCH",
                            body: JSON.stringify({ role: roleSelect.value })
                        });
                        if (window.CRM) window.CRM.showToast("Role updated.", "success");
                        await loadStaff();
                    } catch (error) {
                        if (window.CRM) window.CRM.showToast(error.message, "error");
                        await loadStaff();
                    }
                });
                roleCell.appendChild(roleSelect);
            } else {
                roleCell.textContent = (member.role || "").replaceAll("_", " ");
            }
            row.appendChild(roleCell);

            row.appendChild(createCell(member.designation));
            row.appendChild(createCell(member.email));
            row.appendChild(createCell(member.phone));

            const employment = member.employmentType === "monthly"
                ? "Monthly"
                : member.employmentType === "freelance"
                    ? "Freelance"
                    : "—";

            row.appendChild(createCell(employment));

            const skills = Array.isArray(member.skills)
                ? member.skills.join(", ")
                : "";

            row.appendChild(createCell(skills || "—"));

            if (canManageStaff) {
                let compensationText = "—";

                if (member.compensation) {
                    const amount = Number(member.compensation.amount);

                    if (Number.isFinite(amount)) {
                        const formattedAmount = amount.toLocaleString(
                            "en-IN",
                            {
                                style: "currency",
                                currency: "INR",
                                maximumFractionDigits: 2
                            }
                        );

                        compensationText =
                            `${formattedAmount} ${member.employmentType === "freelance"
                                ? "/ project"
                                : "/ month"
                            }`;
                    }
                }

                row.appendChild(createCell(compensationText));
            }

            const actionsCell = document.createElement("td");

            if (canManageStaff) {
                const editButton = document.createElement("button");
                editButton.type = "button";
                editButton.textContent = "Edit";
                editButton.addEventListener("click", () => {
                    openEditModal(member);
                });

                actionsCell.appendChild(editButton);

                const canDelete = isAdmin || (
                    role === "manager" && member.role === "team_member"
                );

                if (canDelete) {
                    const deleteButton = document.createElement("button");

                    deleteButton.type = "button";
                    deleteButton.textContent = "Delete";
                    deleteButton.className = "delete-staff-btn";

                    deleteButton.addEventListener("click", async () => {
                        const confirmed = await window.CRM.confirmDialog({
                            title: "Delete Staff Member",
                            message: `Delete ${member.name}? This action cannot be undone.`,
                            confirmText: "Delete"
                        });

                        if (!confirmed) return;

                        try {
                            await apiRequest(
                                `/users/${encodeURIComponent(member._id)}`,
                                { method: "DELETE" }
                            );

                            message.textContent = `${member.name} was deleted successfully.`;
                            await loadStaff();

                        } catch (error) {
                            message.textContent = error.message;
                        }
                    });

                    actionsCell.appendChild(deleteButton);
                }

            } else {
                actionsCell.textContent = "—";
            }

            row.appendChild(actionsCell);
            tableBody.appendChild(row);
        });

        document.getElementById("team-page-info").textContent =
            `Page ${currentPage} of ${totalPages}`;

        document.getElementById("prev-team-page").disabled =
            currentPage === 1;

        document.getElementById("next-team-page").disabled =
            currentPage === totalPages;
    }

    // Search and filters
    document.getElementById("search-team-btn").addEventListener("click", () => {
        currentPage = 1;
        renderStaff();
    });

    searchInput.addEventListener("input", () => {
        currentPage = 1;
        renderStaff();
    });

    employmentFilter.addEventListener("change", () => {
        currentPage = 1;
        renderStaff();
    });

    document.getElementById("prev-team-page").addEventListener("click", () => {
        if (currentPage > 1) {
            currentPage--;
            renderStaff();
        }
    });

    document.getElementById("next-team-page").addEventListener("click", () => {
        const totalFiltered = staffMembers.filter(member => {
            const term = searchInput.value.trim().toLowerCase();

            const matchesSearch = [
                member.name,
                member.designation,
                member.email,
                member.phone,
                ...(Array.isArray(member.skills) ? member.skills : [])
            ].join(" ").toLowerCase().includes(term);

            return matchesSearch &&
                (!employmentFilter.value ||
                    member.employmentType === employmentFilter.value);
        }).length;

        if (currentPage < Math.ceil(totalFiltered / pageSize)) {
            currentPage++;
            renderStaff();
        }
    });

    // Modal controls
    function openModal() {
        formMessage.textContent = "";
        modal.classList.remove("hidden");
    }

    function closeModal() {
        modal.classList.add("hidden");
        form.reset();
        document.getElementById("staff-id").value = "";
        document.getElementById("staff-modal-title").textContent =
            "Add Staff Member";
        document.getElementById("password-field").hidden = false;
        document.getElementById("staff-password").required = true;
        const roleField = document.getElementById("role-field");
        if (roleField) roleField.hidden = false;
        saveButton.textContent = "Save Staff Member";
        formMessage.textContent = "";
    }

    addButton.addEventListener("click", () => {
        if (!isAdmin) return;

        closeModal();
        openModal();
    });

    document.getElementById("close-staff-modal")
        .addEventListener("click", closeModal);

    document.getElementById("cancel-staff-form")
        .addEventListener("click", closeModal);

    // Change compensation label
    document.getElementById("staff-employment-type")
        .addEventListener("change", event => {
            const isFreelance = event.target.value === "freelance";

            document.getElementById("compensation-label").textContent =
                isFreelance ? "Payment Per Project (₹)" : "Monthly Salary (₹)";

            document.getElementById("compensation-help").textContent =
                isFreelance
                    ? "Payment for each project."
                    : "Fixed monthly compensation.";
        });

    // Open existing staff for editing
    function openEditModal(member) {
        if (!canManageStaff) return;

        closeModal();

        document.getElementById("staff-modal-title").textContent =
            "Edit Staff Member";

        document.getElementById("staff-id").value = member._id;
        document.getElementById("staff-name").value = member.name || "";
        document.getElementById("staff-email").value = member.email || "";
        document.getElementById("staff-phone").value = member.phone || "";
        document.getElementById("staff-designation").value =
            member.designation || "";
        document.getElementById("staff-joining-date").value =
            member.joiningDate
                ? String(member.joiningDate).slice(0, 10)
                : "";

        document.getElementById("staff-employment-type").value =
            member.employmentType || "";

        document.getElementById("staff-compensation").value =
            member.compensation?.amount ?? "";

        document.getElementById("staff-skills").value =
            Array.isArray(member.skills) ? member.skills.join(", ") : "";

        document.getElementById("password-field").hidden = true;
        document.getElementById("staff-password").required = false;
        const roleField = document.getElementById("role-field");
        if (roleField) roleField.hidden = true;

        document.getElementById("compensation-label").textContent =
            member.employmentType === "freelance"
                ? "Payment Per Project (₹)"
                : "Monthly Salary (₹)";

        document.getElementById("compensation-help").textContent =
            member.employmentType === "freelance"
                ? "Payment for each project."
                : "Fixed monthly compensation.";

        saveButton.textContent = "Update Staff Member";

        openModal();
    }

    // Form submission
    form.addEventListener("submit", async event => {
        event.preventDefault();

        const staffId = document.getElementById("staff-id").value;
        const employmentType =
            document.getElementById("staff-employment-type").value;

        const amount = Number(
            document.getElementById("staff-compensation").value
        );

        const skills = document.getElementById("staff-skills").value
            .split(",")
            .map(skill => skill.trim())
            .filter(Boolean);

        if (!canManageStaff) {
            formMessage.textContent = "You do not have permission to edit staff.";
            return;
        }

        if (!staffId && !isAdmin) {
            formMessage.textContent = "Only Admin can add staff members.";
            return;
        }

        if (!["monthly", "freelance"].includes(employmentType)) {
            formMessage.textContent = "Select a valid employment type.";
            return;
        }

        if (!Number.isFinite(amount) || amount <= 0) {
            formMessage.textContent = "Enter a compensation amount greater than 0.";
            return;
        }

        const payload = {
            name: document.getElementById("staff-name").value.trim(),
            email: document.getElementById("staff-email").value.trim(),
            phone: document.getElementById("staff-phone").value.trim(),
            designation: document.getElementById("staff-designation").value.trim(),
            joiningDate: document.getElementById("staff-joining-date").value,
            employmentType,
            compensation: {
                amount,
                basis: employmentType === "freelance"
                    ? "per_project"
                    : "monthly"
            },
            skills
        };

        if (!payload.name || !payload.email || !payload.phone ||
            !payload.designation || !payload.joiningDate) {
            formMessage.textContent = "Please complete all required fields.";
            return;
        }

        if (!staffId) {
            payload.password =
                document.getElementById("staff-password").value;

            const roleInput = document.getElementById("staff-role");
            payload.role = roleInput ? roleInput.value : "team_member";

            if (!payload.password) {
                formMessage.textContent = "Enter a password for the new account.";
                return;
            }
        }

        saveButton.disabled = true;
        saveButton.textContent = staffId ? "Updating..." : "Saving...";
        formMessage.textContent = "";

        try {
            await apiRequest(
                staffId ? `/users/${encodeURIComponent(staffId)}` : "/users",
                {
                    method: staffId ? "PATCH" : "POST",
                    body: JSON.stringify(payload)
                }
            );

            closeModal();
            message.textContent = staffId
                ? "Staff member updated successfully."
                : "Staff member added successfully.";

            await loadStaff();
        } catch (error) {
            formMessage.textContent = error.message;
        } finally {
            saveButton.disabled = false;
            saveButton.textContent = staffId
                ? "Update Staff Member"
                : "Save Staff Member";
        }
    });

    // Tabs & Client Portal Users
    const teamTabs = document.querySelectorAll(".team-tab");
    const staffPanel = document.getElementById("staff-tab-panel");
    const clientsPanel = document.getElementById("clients-tab-panel");
    const cuModal = document.getElementById("client-user-modal");
    const cuForm = document.getElementById("client-user-form");
    const cuTableBody = document.getElementById("client-users-table-body");
    const cuAddBtn = document.getElementById("add-client-user-btn");
    const cuMessage = document.getElementById("client-users-message");

    if (cuAddBtn && !isAdmin) cuAddBtn.hidden = true;

    teamTabs.forEach(tab => {
        tab.addEventListener("click", () => {
            const target = tab.dataset.tab;
            teamTabs.forEach(t => t.classList.toggle("active", t === tab));
            staffPanel.hidden = target !== "staff";
            clientsPanel.hidden = target !== "clients";
            if (target === "clients") {
                loadClientUsers();
            }
        });
    });

    async function loadClientUsers() {
        try {
            const data = await apiRequest("/users/clients");
            cuTableBody.replaceChildren();
            if (!data.length) {
                const row = document.createElement("tr");
                const cell = createCell("No client portal accounts yet.");
                cell.colSpan = 5;
                row.appendChild(cell);
                cuTableBody.appendChild(row);
                return;
            }
            data.forEach(u => {
                const row = document.createElement("tr");
                row.appendChild(createCell(u.name));
                row.appendChild(createCell(u.email));
                row.appendChild(createCell(u.clientCompany ? `${u.clientName} — ${u.clientCompany}` : u.clientName));
                row.appendChild(createCell(u.createdAt ? new Date(u.createdAt).toLocaleDateString("en-IN") : "—"));
                const actions = document.createElement("td");
                if (isAdmin) {
                    const delBtn = document.createElement("button");
                    delBtn.type = "button";
                    delBtn.textContent = "Delete";
                    delBtn.className = "delete-staff-btn";
                    delBtn.addEventListener("click", async () => {
                        const ok = await window.CRM.confirmDialog({
                            title: "Delete Client Login",
                            message: `Delete client portal login for ${u.name}?`,
                            confirmText: "Delete"
                        });
                        if (!ok) return;
                        try {
                            await apiRequest(`/users/${encodeURIComponent(u._id)}`, { method: "DELETE" });
                            cuMessage.textContent = "Client login deleted.";
                            await loadClientUsers();
                        } catch (error) {
                            cuMessage.textContent = error.message;
                        }
                    });
                    actions.appendChild(delBtn);
                } else {
                    actions.textContent = "—";
                }
                row.appendChild(actions);
                cuTableBody.appendChild(row);
            });
        } catch (error) {
            cuMessage.textContent = error.message;
        }
    }

    async function openClientUserModal() {
        const select = document.getElementById("cu-client");
        try {
            const res = await apiRequest("/client?limit=50");
            const clients = res.data || [];
            select.innerHTML = '<option value="">Select client...</option>';
            clients.forEach(c => {
                const opt = document.createElement("option");
                opt.value = c._id;
                opt.textContent = `${c.name} — ${c.company}`;
                select.appendChild(opt);
            });
        } catch (error) {
            document.getElementById("client-user-form-message").textContent = error.message;
        }
        cuModal.classList.remove("hidden");
    }

    function closeClientUserModal() {
        cuModal.classList.add("hidden");
        cuForm.reset();
        document.getElementById("client-user-form-message").textContent = "";
    }

    cuAddBtn?.addEventListener("click", openClientUserModal);
    document.getElementById("close-client-user-modal")?.addEventListener("click", closeClientUserModal);
    document.getElementById("cancel-client-user-form")?.addEventListener("click", closeClientUserModal);

    cuForm?.addEventListener("submit", async event => {
        event.preventDefault();
        const formMsg = document.getElementById("client-user-form-message");
        formMsg.textContent = "";
        try {
            await apiRequest("/users/client", {
                method: "POST",
                body: JSON.stringify({
                    clientId: document.getElementById("cu-client").value,
                    name: document.getElementById("cu-name").value.trim(),
                    email: document.getElementById("cu-email").value.trim(),
                    password: document.getElementById("cu-password").value
                })
            });
            closeClientUserModal();
            if (window.CRM) window.CRM.showToast("Client portal login created.", "success");
            await loadClientUsers();
        } catch (error) {
            formMsg.textContent = error.message;
        }
    });

    // Initial load
    if (window.CRM) window.CRM.renderSidebar(role, "team");
    loadStaff();
});
