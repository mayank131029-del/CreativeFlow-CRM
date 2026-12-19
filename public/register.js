const form = document.getElementById("register-form");
const msg = document.getElementById("register-message");
const btn = document.getElementById("register-button");

form.addEventListener("submit", async event => {
    event.preventDefault();
    msg.textContent = "";
    btn.disabled = true;
    btn.textContent = "Creating account...";

    const payload = {
        name: document.getElementById("reg-name").value.trim(),
        email: document.getElementById("reg-email").value.trim(),
        password: document.getElementById("reg-password").value
    };

    try {
        const res = await fetch("/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Registration failed.");

        msg.style.color = "#4ade80";
        msg.textContent = "Account created! Redirecting to sign in...";
        form.reset();
        setTimeout(() => { window.location.href = "/"; }, 1200);
    } catch (error) {
        msg.style.color = "#fca5a5";
        msg.textContent = error.message;
    } finally {
        btn.disabled = false;
        btn.textContent = "Create account";
    }
});
