const loginForm = document.getElementById("login-form");
const loginMessage = document.getElementById("login-message");
const loginButton = document.getElementById("login-button");

loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    loginMessage.textContent = "";
    loginButton.disabled = true;
    loginButton.textContent = "Signing in...";

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    try {
        const response = await fetch("/login", {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ email, password })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || data.error || "Login failed.");
        }

        // JWT is kept solely in the httpOnly cookie — never stored in sessionStorage/localStorage
        sessionStorage.removeItem("crmToken");

        const meResponse = await fetch("/me", {
            credentials: "same-origin"
        });

        const meData = await meResponse.json();

        if (!meResponse.ok) {
            throw new Error(meData.message || "Failed to get user information");
        }

        sessionStorage.setItem("crmRole", meData.user.role);

        loginMessage.style.color = "#4ade80";
        loginMessage.textContent = "Login successful. Redirecting...";

        const dashboards = {
            admin: "/dashboard.html",
            manager: "/manager-dashboard.html",
            team_member: "/team-dashboard.html",
            client: "/client-dashboard.html"
        };

        const target = dashboards[meData.user.role];
        if (!target) {
            throw new Error("Unknown user role");
        }

        window.location.href = target;
    } catch (error) {
        loginMessage.style.color = "#fca5a5";
        loginMessage.textContent = error.message;
    } finally {
        loginButton.disabled = false;
        loginButton.textContent = "Sign in";
    }
});
