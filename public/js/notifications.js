(() => {
    'use strict';

    const toggle = document.querySelector('[data-notification-toggle]');
    if (!toggle) return;

    const countElement = document.querySelector('[data-notification-count]');
    const listElement = document.querySelector('[data-notification-list]');
    const markAllButton = document.querySelector('[data-mark-all-read]');
    let knownIds = new Set(
        Array.from(listElement?.querySelectorAll('[data-notification-id]') || [])
            .map((item) => item.dataset.notificationId)
    );

    function updateCount(count) {
        countElement.textContent = String(count);
        countElement.hidden = count <= 0;
    }

    function showToast(notification) {
        const toast = document.createElement('div');
        toast.className = 'notification-toast';
        toast.innerHTML = '';

        const title = document.createElement('strong');
        title.textContent = notification.title;
        const message = document.createElement('span');
        message.textContent = notification.message;
        toast.append(title, message);
        document.body.appendChild(toast);

        toast.addEventListener('click', () => {
            window.location.href = notification.link || '/bookings';
        });
        window.setTimeout(() => toast.remove(), 6000);
    }

    function renderNotifications(notifications) {
        listElement.innerHTML = '';

        if (!notifications.length) {
            const empty = document.createElement('div');
            empty.className = 'notification-empty';
            empty.textContent = 'No notifications yet.';
            listElement.appendChild(empty);
            return;
        }

        notifications.forEach((notification) => {
            const link = document.createElement('a');
            link.className = `notification-item${notification.read ? '' : ' is-unread'}`;
            link.href = notification.link || '/bookings';
            link.dataset.notificationId = notification._id;

            const title = document.createElement('strong');
            title.textContent = notification.title;
            const message = document.createElement('span');
            message.textContent = notification.message;
            const date = document.createElement('small');
            date.textContent = new Date(notification.createdAt).toLocaleString();
            link.append(title, message, date);

            link.addEventListener('click', () => {
                fetch(`/api/notifications/${encodeURIComponent(notification._id)}/read`, {
                    method: 'PATCH',
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                }).catch(() => {});
            });
            listElement.appendChild(link);
        });
    }

    async function refreshNotifications(showNew = true) {
        try {
            const response = await fetch('/api/notifications', {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            if (!response.ok) return;

            const payload = await response.json();
            updateCount(payload.unreadCount);

            const incomingIds = new Set(payload.notifications.map((item) => item._id));
            if (showNew) {
                payload.notifications
                    .filter((item) => !item.read && !knownIds.has(item._id))
                    .forEach(showToast);
            }
            knownIds = incomingIds;
            renderNotifications(payload.notifications);
        } catch (_) {
            // Polling is best-effort; the next refresh can recover.
        }
    }

    markAllButton.addEventListener('click', async () => {
        try {
            await fetch('/api/notifications/read-all', {
                method: 'PATCH',
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });
            updateCount(0);
            refreshNotifications(false);
        } catch (_) {}
    });

    toggle.addEventListener('click', () => {
        refreshNotifications(false);
    });

    refreshNotifications(false);
    window.setInterval(() => refreshNotifications(true), 10000);
})();
