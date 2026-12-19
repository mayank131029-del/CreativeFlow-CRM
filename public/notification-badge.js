const notificationBadge = document.getElementById("notification-badge");
const notificationBell = document.getElementById("notification-bell");

async function updateNotificationBadge() {
    if (!notificationBadge) return;

    try {
        const response = await fetch("/notifications", {
            credentials: "same-origin"
        });

        if (!response.ok) return;

        const data = await response.json();
        const notifications = Array.isArray(data.notifications) ? data.notifications : [];

        const unreadCount = notifications.filter(
            notification => !notification.isRead
        ).length;

        notificationBadge.textContent = unreadCount > 99 ? "99+" : unreadCount;
        notificationBadge.hidden = unreadCount === 0;
    } catch (error) {
        console.error("Failed to update notification badge:", error);
    }
}

if (notificationBell) {
    notificationBell.addEventListener("click", () => {
        window.location.href = "/notifications.html";
    });
}

updateNotificationBadge();
setInterval(updateNotificationBadge, 20000);
