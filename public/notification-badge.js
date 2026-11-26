
const notificationBadge = document.getElementById("notification-badge");
const notificationBell = document.getElementById("notification-bell");

async function updateNotificationBadge() {
    const token = sessionStorage.getItem("crmToken");

    if (!token || !notificationBadge) return;

    try {
        const response = await fetch("/notifications", {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (!response.ok) return;

        const data = await response.json();

        const unreadCount = data.notifications.filter(
            notification => !notification.isRead
        ).length;

        notificationBadge.textContent =
            unreadCount > 99 ? "99+" : unreadCount;

        notificationBadge.hidden = unreadCount === 0;

    } catch (error) {
        console.error("Failed to update notification badge:", error);
    }
}

// Clicking the bell opens the notifications page
if (notificationBell) {
    notificationBell.addEventListener("click", () => {
        window.location.href = "/notifications.html";
    });
}

updateNotificationBadge();


setInterval(updateNotificationBadge, 20000);
