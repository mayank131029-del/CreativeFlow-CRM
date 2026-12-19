(function () {
    const { escapeHTML, formatDateTime, showToast, apiRequest, initShell } = window.CRM;

    const agencyForm = document.getElementById("agency-form");
    const logoInput = document.getElementById("agency-logo");
    const logoPreview = document.getElementById("logo-preview");
    const agencyMessage = document.getElementById("agency-message");
    const saveButton = document.getElementById("save-agency-btn");

    const agencyFormView = document.getElementById("agency-form-view");
    const agencyProfileView = document.getElementById("agency-profile-view");
    const editAgencyButton = document.getElementById("edit-agency-btn");
    const savedLogoPreview = document.getElementById("saved-logo-preview");

    const profilePanel = document.getElementById("settings-profile-panel");
    const auditPanel = document.getElementById("settings-audit-panel");
    const auditFilter = document.getElementById("audit-entity-filter");
    const auditBody = document.getElementById("audit-log-body");

    let currentLogo = null;
    let currentPreviewObjectURL = null;

    function setAgencyView(editing) {
        agencyFormView.hidden = !editing;
        agencyProfileView.hidden = editing;
    }

    function showMessage(message, type = "") {
        agencyMessage.textContent = message;
        agencyMessage.className = type;
    }

    function showLogo(src) {
        logoPreview.replaceChildren();
        if (!src) {
            logoPreview.textContent = "CF";
            return;
        }
        const image = document.createElement("img");
        image.src = src;
        image.alt = "Agency logo";
        image.onerror = () => {
            logoPreview.replaceChildren();
            logoPreview.textContent = "CF";
        };
        logoPreview.appendChild(image);
    }

    function displayAgencyProfile(agency) {
        document.getElementById("saved-agency-name").textContent = agency.name || "CreativeFlow CRM";
        document.getElementById("agency-profile-subtitle").textContent = agency.website || "Agency profile and billing details";
        document.getElementById("saved-agency-phone").textContent = agency.phone || "—";
        document.getElementById("saved-agency-email").textContent = agency.email || "—";

        const website = document.getElementById("saved-agency-website");
        website.replaceChildren();
        if (agency.website) {
            const link = document.createElement("a");
            link.href = agency.website;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = agency.website;
            website.appendChild(link);
        } else {
            website.textContent = "—";
        }

        document.getElementById("saved-agency-gstin").textContent = agency.gstin || "Not provided";
        document.getElementById("saved-agency-address").textContent = agency.businessAddress || "—";

        savedLogoPreview.replaceChildren();
        if (agency.logo) {
            const image = document.createElement("img");
            image.src = agency.logo;
            image.alt = "Agency logo";
            image.onerror = () => {
                savedLogoPreview.replaceChildren();
                savedLogoPreview.textContent = "CF";
            };
            savedLogoPreview.appendChild(image);
        } else {
            savedLogoPreview.textContent = "CF";
        }
    }

    editAgencyButton.addEventListener("click", () => setAgencyView(true));

    async function loadAgencySettings() {
        try {
            const result = await apiRequest("/agency-settings");
            const setupCompleted = result.setupCompleted === true;

            if (setupCompleted) {
                displayAgencyProfile(result.agency);
                setAgencyView(false);
            } else {
                setAgencyView(true);
            }

            const agency = result.agency;
            document.getElementById("agency-name").value =
                agency.name === "CreativeFlow CRM" ? "" : agency.name || "";
            document.getElementById("agency-phone").value = agency.phone || "";
            document.getElementById("agency-email").value = agency.email || "";
            document.getElementById("agency-website").value = agency.website || "";
            document.getElementById("agency-address").value = agency.businessAddress || "";
            document.getElementById("agency-gstin").value = agency.gstin || "";

            currentLogo = agency.logo || null;
            showLogo(currentLogo);
        } catch (error) {
            showMessage(error.message, "error");
        }
    }

    logoInput.addEventListener("change", () => {
        const file = logoInput.files[0];
        if (!file) {
            showLogo(currentLogo);
            return;
        }
        const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
        if (!allowedTypes.includes(file.type)) {
            logoInput.value = "";
            showLogo(currentLogo);
            showMessage("Choose a PNG, JPG, or WebP image.", "error");
            return;
        }
        if (file.size > 2 * 1024 * 1024) {
            logoInput.value = "";
            showLogo(currentLogo);
            showMessage("The logo must not exceed 2 MB.", "error");
            return;
        }
        if (currentPreviewObjectURL) URL.revokeObjectURL(currentPreviewObjectURL);
        currentPreviewObjectURL = URL.createObjectURL(file);
        showLogo(currentPreviewObjectURL);
        showMessage("");
    });

    agencyForm.addEventListener("submit", async event => {
        event.preventDefault();
        showMessage("");
        const formData = new FormData(agencyForm);
        saveButton.disabled = true;
        saveButton.textContent = "Saving...";

        try {
            const result = await apiRequest("/agency-settings", {
                method: "PUT",
                body: formData
            });
            currentLogo = result.agency.logo || null;
            displayAgencyProfile(result.agency);
            setAgencyView(false);
            showToast("Agency settings saved.", "success");
            showMessage("Agency settings saved successfully.", "success");
        } catch (error) {
            showMessage(error.message, "error");
        } finally {
            saveButton.disabled = false;
            saveButton.textContent = "Save Changes";
        }
    });

    // ---------- AUDIT LOG TAB ----------
    async function loadAuditLogs() {
        const entityType = auditFilter?.value || "";
        const qs = entityType ? `?entityType=${encodeURIComponent(entityType)}&limit=50` : "?limit=50";
        try {
            const data = await apiRequest(`/audit-logs${qs}`);
            const logs = data.logs || [];
            if (!logs.length) {
                auditBody.innerHTML = '<tr><td colspan="4" class="muted-text">No audit events recorded yet.</td></tr>';
                return;
            }
            auditBody.innerHTML = logs.map(l => `
                <tr>
                    <td>${formatDateTime(l.createdAt)}</td>
                    <td>
                        <strong>${escapeHTML(l.actorName || "System")}</strong>
                        ${l.actorRole ? `<small class="sub-meta">${escapeHTML(l.actorRole)}</small>` : ""}
                    </td>
                    <td><span class="type-badge">${escapeHTML(l.action)}</span></td>
                    <td>${escapeHTML(l.summary || "—")}</td>
                </tr>
            `).join("");
        } catch (error) {
            auditBody.innerHTML = `<tr><td colspan="4">${escapeHTML(error.message)}</td></tr>`;
        }
    }

    document.querySelectorAll("[data-settings-tab]").forEach(btn => {
        btn.addEventListener("click", () => {
            const tab = btn.dataset.settingsTab;
            document.querySelectorAll("[data-settings-tab]").forEach(b => b.classList.toggle("active", b === btn));
            profilePanel.hidden = tab !== "profile";
            auditPanel.hidden = tab !== "audit";
            if (tab === "audit") loadAuditLogs();
        });
    });

    auditFilter?.addEventListener("change", loadAuditLogs);

    initShell({ active: "profile" }).then(user => {
        if (user) loadAgencySettings();
    });
})();
