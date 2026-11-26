
const loginForm = document.getElementById("login-form");
const loginMessage = document.getElementById("login-message");
const loginButton = document.getElementById("login-button");

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    loginMessage.textContent = "";
    loginButton.disabled = true;
    loginButton.textContent = "Signing in...";

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    try {
        const response = await fetch("/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ email, password })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || data.error || "Login failed.");
        }

        if (!data.token) {
            throw new Error("The server response did not contain a token.");
        }

        sessionStorage.setItem("crmToken", data.token);

        const meResponse = await fetch("/me", {
            headers: {
                Authorization: `Bearer ${data.token}`
            }
        });

        const meData = await meResponse.json();

        if (!meResponse.ok) {
            throw new Error(meData.message || "Failed to get user information");
        }

        sessionStorage.setItem("crmRole", meData.user.role);

        loginMessage.style.color = "#4ade80";
        loginMessage.textContent = "Login successful. Token received.";



        if (meData.user.role === "admin") {
            window.location.href = "/dashboard.html";
        } else if (meData.user.role === "manager") {
            window.location.href = "/manager-dashboard.html";
        } else if (meData.user.role === "team_member") {
            window.location.href = "/team-dashboard.html";
        } else if (meData.user.role === "client") {
            window.location.href = "/client-dashboard.html";
        } else {
            throw new Error("Unknown user role");
        }
        // We'll redirect to the dashboard in the next step.
    } catch (error) {
        loginMessage.style.color = "#fca5a5";
        loginMessage.textContent = error.message;
    } finally {
        loginButton.disabled = false;
        loginButton.textContent = "Sign in";
    }
});
