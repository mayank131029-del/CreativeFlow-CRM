
const token = sessionStorage.getItem("crmToken");

const agencyForm = document.getElementById("agency-form");
const logoInput = document.getElementById("agency-logo");
const logoPreview = document.getElementById("logo-preview");
const agencyMessage = document.getElementById("agency-message");
const saveButton = document.getElementById("save-agency-btn");
const logoutButton = document.getElementById("logout-btn");

const agencyFormView = document.getElementById("agency-form-view");
const agencyProfileView = document.getElementById("agency-profile-view");
const editAgencyButton = document.getElementById("edit-agency-btn");
const savedLogoPreview = document.getElementById("saved-logo-preview");

let setupCompleted = false;

function setAgencyView(editing) {
    agencyFormView.hidden = !editing;
    agencyProfileView.hidden = editing;
}

function displayAgencyProfile(agency) {
    document.getElementById("saved-agency-name").textContent =
        agency.name || "CreativeFlow CRM";

    document.getElementById("agency-profile-subtitle").textContent =
        agency.website || "Agency profile and billing details";

    document.getElementById("saved-agency-phone").textContent =
        agency.phone || "—";

    document.getElementById("saved-agency-email").textContent =
        agency.email || "—";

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

    document.getElementById("saved-agency-gstin").textContent =
        agency.gstin || "Not provided";

    document.getElementById("saved-agency-address").textContent =
        agency.businessAddress || "—";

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

editAgencyButton.addEventListener("click", () => {
    setAgencyView(true);
});


let currentLogo = null;

if (!token) {
    window.location.replace("/");
}

logoutButton?.addEventListener("click", () => {
    sessionStorage.removeItem("crmToken");
    window.location.replace("/");
});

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

async function loadAgencySettings() {
    try {
        const response = await fetch("/agency-settings", {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (response.status === 401 || response.status === 403) {
            showMessage("You are not authorized to view these settings.", "error");
            return;
        }

        const result = await response.json();

        setupCompleted = result.setupCompleted === true;

        if (setupCompleted) {
            displayAgencyProfile(result.agency);
            setAgencyView(false);
        } else {
            setAgencyView(true);
        }


        if (!response.ok) {
            throw new Error(result.message || "Unable to load agency settings.");
        }

        const agency = result.agency;

        document.getElementById("agency-name").value =
            agency.name === "CreativeFlow CRM" ? "" : agency.name || "";

        document.getElementById("agency-phone").value = agency.phone || "";
        document.getElementById("agency-email").value = agency.email || "";
        document.getElementById("agency-website").value = agency.website || "";
        document.getElementById("agency-address").value =
            agency.businessAddress || "";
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

    const allowedTypes = [
        "image/png",
        "image/jpeg",
        "image/webp"
    ];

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

    const previewURL = URL.createObjectURL(file);
    showLogo(previewURL);
    showMessage("");
});

agencyForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    showMessage("");

    const formData = new FormData(agencyForm);

    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {
        const response = await fetch("/agency-settings", {
            method: "PUT",
            headers: {
                Authorization: `Bearer ${token}`
            },
            body: formData
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Failed to save agency settings.");
        }


        currentLogo = result.agency.logo || null;
        setupCompleted = true;

        displayAgencyProfile(result.agency);
        setAgencyView(false);

        showMessage("Agency settings saved successfully.", "success");

    } catch (error) {
        showMessage(error.message, "error");
    } finally {
        saveButton.disabled = false;
        saveButton.textContent = "Save Changes";
    }
});

loadAgencySettings();
