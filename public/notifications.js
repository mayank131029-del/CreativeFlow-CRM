(function () {
    const { escapeHTML, formatDateTime, showToast, confirmDialog, apiRequest, initShell } = window.CRM;

    const notificationsList = document.getElementById("notifications-list");
    const notificationsMessage = document.getElementById("notifications-message");
    const unreadCount = document.getElementById("unread-count");
    const notificationFilter = document.getElementById("notification-filter");
    const notificationBadge = document.getElementById("notification-badge");
    const markAllReadBtn = document.getElementById("mark-all-read-btn");

    let allNotifications = [];

    async function loadNotifications() {
        try {
            const data = await apiRequest("/notifications");
            allNotifications = data.notifications || [];
            const unread = allNotifications.filter(n => !n.isRead).length;

            unreadCount.textContent = `Unread: ${unread}`;
            if (notificationBadge) {
                notificationBadge.textContent = unread > 99 ? "99+" : unread;
                notificationBadge.hidden = unread === 0;
            }
            renderNotifications();
        } catch (error) {
            notificationsMessage.textContent = error.message;
        }
    }

    function renderNotifications() {
        const filter = notificationFilter.value;
        const filtered = filter === "unread"
            ? allNotifications.filter(n => !n.isRead)
            : filter === "read"
                ? allNotifications.filter(n => n.isRead)
                : allNotifications;

        if (!filtered.length) {
            notificationsList.innerHTML = `<p class="empty-notifications">No ${filter === "all" ? "" : filter + " "}notifications found.</p>`;
            return;
        }

        notificationsList.innerHTML = filtered.map(n => `
            <div class="notification-card ${n.isRead ? "read" : "unread"}">
                <div class="notification-card-content">
                    <div class="notification-card-header">
                        <strong>${escapeHTML(n.type)}</strong>
                        <span>${n.isRead ? "Read" : "Unread"}</span>
                    </div>
                    <p>${escapeHTML(n.message)}</p>
                    <small>${formatDateTime(n.createdAt)}</small>
                    <div class="notification-actions">
                        ${!n.isRead ? `<button class="mark-read-btn" data-id="${escapeHTML(n._id)}" type="button">Mark as Read</button>` : ""}
                        <button class="delete-notification-btn" data-id="${escapeHTML(n._id)}" type="button">Delete</button>
                    </div>
                </div>
            </div>
        `).join("");
    }

    notificationsList.addEventListener("click", async event => {
        const deleteBtn = event.target.closest(".delete-notification-btn");
        if (deleteBtn) {
            const ok = await confirmDialog({
                title: "Delete Notification",
                message: "Remove this notification?",
                confirmText: "Delete"
            });
            if (!ok) return;
            try {
                await apiRequest(`/notifications/${encodeURIComponent(deleteBtn.dataset.id)}`, { method: "DELETE" });
                showToast("Notification deleted.", "success");
                await loadNotifications();
            } catch (error) {
                notificationsMessage.textContent = error.message;
            }
            return;
        }

        const readBtn = event.target.closest(".mark-read-btn");
        if (readBtn) {
            try {
                await apiRequest(`/notifications/${encodeURIComponent(readBtn.dataset.id)}/read`, { method: "PATCH" });
                await loadNotifications();
            } catch (error) {
                notificationsMessage.textContent = error.message;
            }
        }
    });

    markAllReadBtn.addEventListener("click", async () => {
        try {
            const data = await apiRequest("/notifications/read-all", { method: "PATCH" });
            showToast(data.message || "All marked as read.", "success");
            await loadNotifications();
        } catch (error) {
            notificationsMessage.textContent = error.message;
        }
    });

    notificationFilter.addEventListener("change", renderNotifications);

    initShell({ active: "notifications" }).then(user => {
        if (user) loadNotifications();
    });
})();
