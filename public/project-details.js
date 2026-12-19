(async function () {
    const {
        escapeHTML,
        formatDate,
        formatDateTime,
        formatStatus,
        showToast,
        confirmDialog,
        promptDialog,
        apiRequest,
        initShell
    } = window.CRM;

    const params = new URLSearchParams(window.location.search);
    const projectId = params.get("id");

    if (!projectId) {
        window.location.replace("/projects.html");
        return;
    }

    const user = await initShell({ active: "projects" });
    if (!user) return;

    const role = user.role;
    const isAdmin = role === "admin";
    const isStaff = ["admin", "manager", "team_member"].includes(role);
    const isClient = role === "client";

    let filesData = [];
    let commentsData = [];
    let approvalsData = [];
    let revisionsData = [];

    // Tabs
    const tabButtons = document.querySelectorAll(".ws-tab");
    const tabPanels = document.querySelectorAll(".ws-panel");

    tabButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            const target = btn.dataset.tab;
            tabButtons.forEach(b => b.classList.toggle("active", b === btn));
            tabPanels.forEach(p => { p.hidden = p.id !== `tab-${target}`; });
        });
    });

    if (isStaff) {
        document.getElementById("add-file-card").hidden = false;
        document.getElementById("request-approval-card").hidden = false;
    }

    async function loadProject() {
        try {
            const project = await apiRequest(`/projects/${encodeURIComponent(projectId)}`);
            document.getElementById("workspace-topbar-title").textContent = project.name || "Project";
            document.getElementById("ws-project-name").textContent = project.name || "Untitled Project";

            const statusEl = document.getElementById("ws-project-status");
            statusEl.textContent = formatStatus(project.status);
            statusEl.className = `status-pill pill-${String(project.status || "planning").toLowerCase().replace(/_/g, "-")}`;

            document.getElementById("ws-project-client").textContent =
                `${project.clientName || "Unknown client"}${project.clientCompany ? " · " + project.clientCompany : ""}`;
            document.getElementById("ws-start-date").textContent = formatDate(project.startDate);
            document.getElementById("ws-deadline").textContent = formatDate(project.deadline);
            document.getElementById("ws-description").textContent =
                project.description || "No description provided for this project.";

            const teamList = document.getElementById("ws-team-list");
            const members = project.assignedUserDetails || [];
            if (!members.length) {
                teamList.innerHTML = '<span class="muted-text">No team members assigned yet.</span>';
            } else {
                teamList.innerHTML = members.map(m => `
                    <span class="member-chip">
                        <strong>${escapeHTML(m.name)}</strong>
                        ${m.designation ? `<small>${escapeHTML(m.designation)}</small>` : ""}
                    </span>
                `).join("");
            }
        } catch (error) {
            showToast(error.message, "error");
            document.getElementById("ws-project-name").textContent = "Unable to load project";
        }
    }

    // ---------- FILES ----------
    async function loadFiles() {
        const tbody = document.getElementById("files-table-body");
        const select = document.getElementById("approval-file-select");
        try {
            filesData = await apiRequest(`/files?projectId=${encodeURIComponent(projectId)}`);
            document.getElementById("kpi-files").textContent = filesData.length;

            if (select) {
                select.innerHTML = '<option value="">Select a file...</option>' +
                    filesData.map(f => `<option value="${escapeHTML(f._id)}">${escapeHTML(f.name)}</option>`).join("");
            }

            if (!filesData.length) {
                tbody.innerHTML = '<tr><td colspan="5" class="muted-text">No files added yet.</td></tr>';
                return;
            }

            tbody.innerHTML = filesData.map(f => {
                const sizeText = f.size
                    ? ` · ${f.size > 1024 * 1024 ? (f.size / (1024 * 1024)).toFixed(1) + " MB" : Math.max(1, Math.round(f.size / 1024)) + " KB"}`
                    : "";
                return `
                <tr>
                    <td>
                        <a href="${escapeHTML(f.url)}" target="_blank" rel="noopener noreferrer" class="table-link">
                            ${escapeHTML(f.name)} ↗
                        </a>
                        ${f.storage === "local" ? `<small class="sub-meta">Uploaded${escapeHTML(sizeText)}</small>` : `<small class="sub-meta">External link</small>`}
                    </td>
                    <td><span class="type-badge">${escapeHTML(formatStatus(f.type))}</span></td>
                    <td>${escapeHTML(f.uploadedByName || "Unknown")}</td>
                    <td>${formatDate(f.createdAt)}</td>
                    <td class="action-cell">
                        ${isStaff ? `<button type="button" class="btn-sm btn-outline" data-action="quick-approve" data-file-id="${escapeHTML(f._id)}">Request Approval</button>` : ""}
                        ${isAdmin ? `<button type="button" class="btn-sm btn-danger-sm" data-action="delete-file" data-id="${escapeHTML(f._id)}">Delete</button>` : ""}
                    </td>
                </tr>
            `;
            }).join("");
        } catch (error) {
            tbody.innerHTML = `<tr><td colspan="5">${escapeHTML(error.message)}</td></tr>`;
        }
    }

    // Toggle between real file upload and external link
    const fileModeButtons = document.querySelectorAll("[data-file-mode]");
    const uploadFileForm = document.getElementById("upload-file-form");
    const addFileForm = document.getElementById("add-file-form");

    fileModeButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            const isUpload = btn.dataset.fileMode === "upload";
            fileModeButtons.forEach(b => b.classList.toggle("active", b === btn));
            uploadFileForm.hidden = !isUpload;
            addFileForm.hidden = isUpload;
        });
    });

    uploadFileForm.addEventListener("submit", async event => {
        event.preventDefault();
        const fileInput = document.getElementById("upload-file-input");
        const selected = fileInput.files[0];
        if (!selected) return;

        const uploadBtn = document.getElementById("upload-file-btn");
        const formData = new FormData();
        formData.append("file", selected);
        formData.append("projectId", projectId);
        formData.append("name", document.getElementById("upload-file-name").value.trim());
        formData.append("type", document.getElementById("upload-file-type").value);

        uploadBtn.disabled = true;
        uploadBtn.textContent = "Uploading...";
        try {
            await apiRequest("/files/upload", { method: "POST", body: formData });
            uploadFileForm.reset();
            showToast("File uploaded successfully.", "success");
            await loadFiles();
        } catch (error) {
            showToast(error.message, "error");
        } finally {
            uploadBtn.disabled = false;
            uploadBtn.textContent = "Upload (max 10 MB)";
        }
    });

    addFileForm.addEventListener("submit", async event => {
        event.preventDefault();
        const payload = {
            name: document.getElementById("file-name").value.trim(),
            projectId,
            url: document.getElementById("file-url").value.trim(),
            type: document.getElementById("file-type").value
        };

        try {
            await apiRequest("/files", { method: "POST", body: JSON.stringify(payload) });
            event.target.reset();
            showToast("File added to project.", "success");
            await loadFiles();
        } catch (error) {
            showToast(error.message, "error");
        }
    });

    document.getElementById("files-table-body").addEventListener("click", async event => {
        const approveBtn = event.target.closest('[data-action="quick-approve"]');
        if (approveBtn) {
            const fileId = approveBtn.dataset.fileId;
            try {
                await apiRequest("/approvals", {
                    method: "POST",
                    body: JSON.stringify({ projectId, fileId, message: "Please review this deliverable." })
                });
                showToast("Approval request sent to client.", "success");
                await loadApprovals();
            } catch (error) {
                showToast(error.message, "error");
            }
            return;
        }

        const delBtn = event.target.closest('[data-action="delete-file"]');
        if (delBtn) {
            const ok = await confirmDialog({
                title: "Delete File",
                message: "Remove this file from the project?",
                confirmText: "Delete File"
            });
            if (!ok) return;
            try {
                await apiRequest(`/files/${encodeURIComponent(delBtn.dataset.id)}`, { method: "DELETE" });
                showToast("File deleted.", "success");
                await loadFiles();
            } catch (error) {
                showToast(error.message, "error");
            }
        }
    });

    // ---------- COMMENTS ----------
    async function loadComments() {
        const thread = document.getElementById("comments-thread");
        try {
            commentsData = await apiRequest(`/comments?projectId=${encodeURIComponent(projectId)}`);
            document.getElementById("kpi-comments").textContent = commentsData.length;

            if (!commentsData.length) {
                thread.innerHTML = '<p class="muted-text">No comments yet. Start the conversation below.</p>';
                return;
            }

            thread.innerHTML = commentsData.map(c => {
                const isOwn = String(c.userId) === String(user._id);
                const canModify = isOwn || role === "admin" || role === "manager";
                return `
                    <article class="comment-item${isOwn ? " comment-own" : ""}">
                        <div class="comment-header">
                            <div>
                                <strong>${escapeHTML(c.authorName || "User")}</strong>
                                ${c.authorRole ? `<span class="role-tag">${escapeHTML(formatStatus(c.authorRole))}</span>` : ""}
                            </div>
                            <div class="comment-meta">
                                <small>${formatDateTime(c.createdAt)}</small>
                                ${canModify ? `
                                    <button type="button" class="link-btn" data-action="edit-comment" data-id="${escapeHTML(c._id)}">Edit</button>
                                    <button type="button" class="link-btn link-danger" data-action="delete-comment" data-id="${escapeHTML(c._id)}">Delete</button>
                                ` : ""}
                            </div>
                        </div>
                        <p class="comment-body">${escapeHTML(c.message)}</p>
                    </article>
                `;
            }).join("");
        } catch (error) {
            thread.innerHTML = `<p class="muted-text">${escapeHTML(error.message)}</p>`;
        }
    }

    document.getElementById("add-comment-form").addEventListener("submit", async event => {
        event.preventDefault();
        const input = document.getElementById("comment-message");
        const message = input.value.trim();
        if (!message) return;

        try {
            await apiRequest("/comments", {
                method: "POST",
                body: JSON.stringify({ projectId, message })
            });
            input.value = "";
            showToast("Comment posted.", "success");
            await loadComments();
        } catch (error) {
            showToast(error.message, "error");
        }
    });

    document.getElementById("comments-thread").addEventListener("click", async event => {
        const editBtn = event.target.closest('[data-action="edit-comment"]');
        if (editBtn) {
            const comment = commentsData.find(c => String(c._id) === editBtn.dataset.id);
            if (!comment) return;
            const next = await promptDialog({
                title: "Edit Comment",
                label: "Message",
                value: comment.message,
                confirmText: "Update Comment"
            });
            if (next === null || !next.trim()) return;
            try {
                await apiRequest(`/comments/${encodeURIComponent(comment._id)}`, {
                    method: "PATCH",
                    body: JSON.stringify({ message: next.trim() })
                });
                showToast("Comment updated.", "success");
                await loadComments();
            } catch (error) {
                showToast(error.message, "error");
            }
            return;
        }

        const delBtn = event.target.closest('[data-action="delete-comment"]');
        if (delBtn) {
            const ok = await confirmDialog({
                title: "Delete Comment",
                message: "Delete this comment from the project thread?",
                confirmText: "Delete"
            });
            if (!ok) return;
            try {
                await apiRequest(`/comments/${encodeURIComponent(delBtn.dataset.id)}`, { method: "DELETE" });
                showToast("Comment deleted.", "success");
                await loadComments();
            } catch (error) {
                showToast(error.message, "error");
            }
        }
    });

    // ---------- APPROVALS ----------
    async function loadApprovals() {
        const list = document.getElementById("approvals-list");
        try {
            approvalsData = await apiRequest(`/approvals?projectId=${encodeURIComponent(projectId)}`);
            const pendingCount = approvalsData.filter(a => a.status === "pending").length;
            document.getElementById("kpi-approvals").textContent = pendingCount;

            if (!approvalsData.length) {
                list.innerHTML = '<article class="ws-card"><p class="muted-text">No approval requests yet.</p></article>';
                return;
            }

            list.innerHTML = approvalsData.map(a => `
                <article class="ws-card approval-card">
                    <div class="card-row-header">
                        <div>
                            <h4>
                                ${a.fileUrl
                                    ? `<a href="${escapeHTML(a.fileUrl)}" target="_blank" rel="noopener noreferrer" class="table-link">${escapeHTML(a.fileName)} ↗</a>`
                                    : escapeHTML(a.fileName)}
                            </h4>
                            <small class="muted-text">Requested by ${escapeHTML(a.requestedByName)} · ${formatDateTime(a.createdAt)}</small>
                        </div>
                        <span class="status-pill pill-${escapeHTML(a.status)}">${escapeHTML(formatStatus(a.status))}</span>
                    </div>
                    ${a.message ? `<p class="card-body-text">${escapeHTML(a.message)}</p>` : ""}
                    ${a.reviewComment ? `<p class="review-note"><strong>Client feedback:</strong> ${escapeHTML(a.reviewComment)}</p>` : ""}
                    ${isClient && a.status === "pending" ? `
                        <div class="review-actions">
                            <input type="text" class="review-comment-input" id="review-note-${escapeHTML(a._id)}" placeholder="Add approval note or requested changes...">
                            <button type="button" class="btn-sm btn-success-sm" data-action="review-approval" data-status="approved" data-id="${escapeHTML(a._id)}">Approve</button>
                            <button type="button" class="btn-sm btn-danger-sm" data-action="review-approval" data-status="changes_requested" data-id="${escapeHTML(a._id)}">Request Changes</button>
                        </div>
                    ` : ""}
                    ${a.reviewedAt ? `<small class="muted-text">Reviewed by ${escapeHTML(a.reviewedByName || "Client")} on ${formatDateTime(a.reviewedAt)}</small>` : ""}
                </article>
            `).join("");
        } catch (error) {
            list.innerHTML = `<article class="ws-card"><p>${escapeHTML(error.message)}</p></article>`;
        }
    }

    document.getElementById("request-approval-form").addEventListener("submit", async event => {
        event.preventDefault();
        const fileId = document.getElementById("approval-file-select").value;
        const message = document.getElementById("approval-message").value.trim();
        if (!fileId) return;

        try {
            await apiRequest("/approvals", {
                method: "POST",
                body: JSON.stringify({ projectId, fileId, message })
            });
            event.target.reset();
            showToast("Approval request created.", "success");
            await loadApprovals();
        } catch (error) {
            showToast(error.message, "error");
        }
    });

    document.getElementById("approvals-list").addEventListener("click", async event => {
        const btn = event.target.closest('[data-action="review-approval"]');
        if (!btn) return;
        const id = btn.dataset.id;
        const status = btn.dataset.status;
        const commentInput = document.getElementById(`review-note-${id}`);
        const reviewComment = (commentInput?.value || "").trim();

        if (status === "changes_requested" && !reviewComment) {
            showToast("Please describe the changes you'd like.", "error");
            commentInput?.focus();
            return;
        }

        try {
            await apiRequest(`/approvals/${encodeURIComponent(id)}/review`, {
                method: "PATCH",
                body: JSON.stringify({ status, reviewComment })
            });
            showToast(
                status === "approved"
                    ? "Deliverable approved!"
                    : "Changes requested and revision created.",
                "success"
            );
            await Promise.all([loadApprovals(), loadRevisions()]);
        } catch (error) {
            showToast(error.message, "error");
        }
    });

    // ---------- REVISIONS ----------
    async function loadRevisions() {
        const list = document.getElementById("revisions-list");
        try {
            const data = await apiRequest(`/revisions?projectId=${encodeURIComponent(projectId)}`);
            revisionsData = data.revisions || [];
            const openCount = revisionsData.filter(r => r.status !== "completed").length;
            document.getElementById("kpi-revisions").textContent = openCount;

            if (!revisionsData.length) {
                list.innerHTML = '<article class="ws-card"><p class="muted-text">No revisions requested yet.</p></article>';
                return;
            }

            list.innerHTML = revisionsData.map(r => `
                <article class="ws-card revision-card">
                    <div class="card-row-header">
                        <div>
                            <p class="card-body-text"><strong>${escapeHTML(r.description)}</strong></p>
                            <small class="muted-text">Requested by ${escapeHTML(r.requestedByName)} · ${formatDateTime(r.createdAt)}</small>
                        </div>
                        <div class="revision-controls">
                            ${isStaff ? `
                                <select class="revision-status-select" data-id="${escapeHTML(r._id)}">
                                    <option value="pending" ${r.status === "pending" ? "selected" : ""}>Pending</option>
                                    <option value="in_progress" ${r.status === "in_progress" ? "selected" : ""}>In Progress</option>
                                    <option value="completed" ${r.status === "completed" ? "selected" : ""}>Completed</option>
                                </select>
                            ` : `<span class="status-pill pill-${escapeHTML(r.status)}">${escapeHTML(formatStatus(r.status))}</span>`}
                            ${isAdmin ? `<button type="button" class="btn-sm btn-danger-sm" data-action="delete-revision" data-id="${escapeHTML(r._id)}">Delete</button>` : ""}
                        </div>
                    </div>
                    ${r.completedAt ? `<small class="muted-text">Completed ${formatDateTime(r.completedAt)}</small>` : ""}
                </article>
            `).join("");
        } catch (error) {
            list.innerHTML = `<article class="ws-card"><p>${escapeHTML(error.message)}</p></article>`;
        }
    }

    document.getElementById("revisions-list").addEventListener("change", async event => {
        const select = event.target.closest(".revision-status-select");
        if (!select) return;
        try {
            await apiRequest(`/revisions/${encodeURIComponent(select.dataset.id)}`, {
                method: "PATCH",
                body: JSON.stringify({ status: select.value })
            });
            showToast("Revision status updated.", "success");
            await loadRevisions();
        } catch (error) {
            showToast(error.message, "error");
            await loadRevisions();
        }
    });

    document.getElementById("revisions-list").addEventListener("click", async event => {
        const delBtn = event.target.closest('[data-action="delete-revision"]');
        if (delBtn) {
            const ok = await confirmDialog({
                title: "Delete Revision",
                message: "Delete this revision request permanently?",
                confirmText: "Delete"
            });
            if (!ok) return;
            try {
                await apiRequest(`/revisions/${encodeURIComponent(delBtn.dataset.id)}`, { method: "DELETE" });
                showToast("Revision deleted.", "success");
                await loadRevisions();
            } catch (error) {
                showToast(error.message, "error");
            }
        }
    });

    await Promise.all([
        loadProject(),
        loadFiles(),
        loadComments(),
        loadApprovals(),
        loadRevisions()
    ]);
})();
