
const token = sessionStorage.getItem("crmToken");

const notificationsList = document.getElementById("notifications-list");
const notificationsMessage = document.getElementById("notifications-message");
const unreadCount = document.getElementById("unread-count");
const notificationFilter = document.getElementById("notification-filter");
const notificationBadge = document.getElementById("notification-badge");


let allNotifications = [];

if (!token) {
    window.location.href = "/";
}


function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}


async function loadNotifications() {
    try {
        const response = await fetch("/notifications", {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || "Failed to load notifications"
            );
        }

        allNotifications = data.notifications;

        const unread = allNotifications.filter(
            notification => !notification.isRead
        ).length;

        unreadCount.textContent = `Unread: ${unread}`;

        notificationBadge.textContent = unread;
        notificationBadge.hidden = unread === 0;

        // Render cards using the selected filter
        renderNotifications();

    } catch (error) {
        console.error(error);
        notificationsMessage.textContent = error.message;
    }
}



notificationsList.addEventListener("click", async (event) => {
    const button = event.target.closest(".mark-read-btn");

    if (!button) return;

    const notificationId = button.dataset.id;

    try {
        const response = await fetch(
            `/notifications/${notificationId}/read`,
            {
                method: "PATCH",
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Failed to mark as read");
        }

        await loadNotifications();
        await updateNotificationBadge();

    } catch (error) {
        notificationsMessage.textContent = error.message;
    }
});


const markAllReadBtn = document.getElementById("mark-all-read-btn");

markAllReadBtn.addEventListener("click", async () => {
    try {
        const response = await fetch("/notifications/read-all", {
            method: "PATCH",
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Failed to update notifications");
        }

        notificationsMessage.textContent = data.message;

        await loadNotifications();
        await updateNotificationBadge();

    } catch (error) {
        notificationsMessage.textContent = error.message;
    }
});




function renderNotifications() {
    const filter = notificationFilter.value;

    let filteredNotifications = allNotifications;

    if (filter === "unread") {
        filteredNotifications = allNotifications.filter(
            notification => !notification.isRead
        );
    } else if (filter === "read") {
        filteredNotifications = allNotifications.filter(
            notification => notification.isRead
        );
    }

    notificationsList.innerHTML = "";

    if (filteredNotifications.length === 0) {
        notificationsList.innerHTML = `
            <p class="empty-notifications">
                No ${filter === "all" ? "" : filter + " "}notifications found.
            </p>
        `;
        return;
    }

    filteredNotifications.forEach(notification => {
        const card = document.createElement("div");

        card.className = notification.isRead
            ? "notification-card read"
            : "notification-card unread";

        card.innerHTML = `
            <div class="notification-card-content">
                <div class="notification-card-header">
                    <strong>${escapeHTML(notification.type)}</strong>
                    <span>
                        ${notification.isRead ? "Read" : "Unread"}
                    </span>
                </div>

                <p>${escapeHTML(notification.message)}</p>

                <small>
                    ${new Date(notification.createdAt).toLocaleString()}
                </small>

                ${!notification.isRead
                ? `
                            <button
                                class="mark-read-btn"
                                data-id="${escapeHTML(String(notification._id))}"
                                type="button"
                            >
                                Mark as Read
                            </button>
                        `
                : ""
            }
            </div>
        `;

        notificationsList.appendChild(card);

    });
}
loadNotifications()

notificationFilter.addEventListener("change", renderNotifications);
