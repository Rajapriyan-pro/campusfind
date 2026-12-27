
/* ---------------- STUDENT DASHBOARD ---------------- */

// Notification tracking
let knownNotificationIds = new Set();
let notificationPollingStarted = false;
let notificationTimer = null;


// Show selected dashboard tab
function showTab(name) {
    $$("[data-panel]").forEach((panel) => {
        panel.hidden = panel.dataset.panel !== name;
    });

    $$(".tabs button").forEach((button) => {
        button.classList.toggle(
            "active",
            button.dataset.tab === name
        );
    });

    // Load notifications whenever Notifications tab is opened
    if (name === "alerts") {
        loadNotifications();
    }
}


// Handle tab button clicks
$$(".tabs button").forEach((button) => {
    button.addEventListener("click", () => {
        showTab(button.dataset.tab);
    });
});


// Open selected tab from URL
const wanted = location.hash.slice(1);
const firstTab = $(".tabs button");

if (firstTab) {
    showTab(
        $(`[data-panel="${CSS.escape(wanted)}"]`)
            ? wanted
            : firstTab.dataset.tab
    );
}


// Safely display database values
function safeText(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}


// Create dashboard statistics
function makeStats(list) {
    return list.map(([label, number]) => `
        <div class="card stat">
            <strong>${number}</strong>
            ${safeText(label)}
        </div>
    `).join("");
}


// Display one report
function makeReportCard(item) {
    const image = item.image_path
        ? `/static/${item.image_path}`
        : "";

    return `
        <div class="card report-card">

            ${
                image
                ? `
                    <img
                        src="${safeText(image)}"
                        alt="${safeText(item.item_name)}"
                        style="width:100%; max-width:250px;
                        height:180px; object-fit:cover;
                        border-radius:10px;"
                    >
                `
                : `<p class="muted">No photograph uploaded.</p>`
            }

            <h3>${safeText(item.item_name)}</h3>

            <p><strong>Type:</strong> ${safeText(item.item_type)}</p>
            <p><strong>Category:</strong> ${safeText(item.category)}</p>
            <p><strong>Brand:</strong> ${safeText(item.brand || "Not specified")}</p>
            <p><strong>Colour:</strong> ${safeText(item.colour || "Not specified")}</p>
            <p><strong>Location:</strong> ${safeText(item.location)}</p>
            <p><strong>Description:</strong> ${safeText(item.description)}</p>
            <p><strong>Date:</strong> ${safeText(item.item_date)}</p>
            <p><strong>Time:</strong> ${safeText(item.item_time || "Not specified")}</p>
            <p><strong>Status:</strong> ${safeText(item.status)}</p>
            <p><strong>Report ID:</strong> ${safeText(item.id)}</p>

        </div>
    `;
}


// Display one possible match
function makeMatchCard(match) {
    const item = match.item;

    const image = item.image_path
        ? `/static/${item.image_path}`
        : "";

    const canClaim = item.item_type === "found";

    return `
        <div class="card report-card">

            <span class="badge">
                ${safeText(match.match_score)}% Match
            </span>

            ${
                image
                ? `
                    <img
                        src="${safeText(image)}"
                        alt="${safeText(item.item_name)}"
                        style="width:100%; max-width:250px;
                        height:180px; object-fit:cover;
                        border-radius:10px;"
                    >
                `
                : `<p class="muted">No photograph available.</p>`
            }

            <h3>${safeText(item.item_name)}</h3>

            <p><strong>Report type:</strong> ${safeText(item.item_type)}</p>
            <p><strong>Category:</strong> ${safeText(item.category)}</p>
            <p><strong>Brand:</strong> ${safeText(item.brand || "Not specified")}</p>
            <p><strong>Colour:</strong> ${safeText(item.colour || "Not specified")}</p>
            <p><strong>Location:</strong> ${safeText(item.location)}</p>
            <p><strong>Description:</strong> ${safeText(item.description)}</p>
            <p><strong>Date:</strong> ${safeText(item.item_date)}</p>

            <p>
                <strong>Possible match for:</strong>
                ${safeText(match.my_item_name)}
            </p>

            <p class="muted">
                This is an automatically suggested match.
                Verify ownership before claiming.
            </p>

            ${
                canClaim
                ? `
                    <button
                        class="btn teal claim-button"
                        data-item-id="${safeText(item.id)}"
                    >
                        Claim This Item
                    </button>
                `
                : `
                    <p class="muted">
                        This is a possible lost report.
                    </p>
                `
            }

        </div>
    `;
}


// Fetch and display smart matches
async function loadSmartMatches() {
    const container = $("#match-list");

    if (!container) return;

    container.innerHTML = `
        <div class="card">
            <p>Searching for possible matches...</p>
        </div>
    `;

    try {
        const response = await fetch("/api/smart-matches");
        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || "Unable to load smart matches."
            );
        }

        const matches = Array.isArray(data) ? data : [];

        if (matches.length === 0) {
            container.innerHTML = `
                <div class="card">
                    <h3>No matches found yet</h3>
                    <p>
                        We couldn't find any matching reports
                        from other students.
                    </p>
                </div>
            `;

            return;
        }

        container.innerHTML = matches
            .map(match => makeMatchCard(match))
            .join("");

    } catch (error) {
        console.error("Smart matching error:", error);

        container.innerHTML = `
            <div class="card">
                <h3>Unable to load matches</h3>
                <p>${safeText(error.message)}</p>
            </div>
        `;
    }
}


// Display one submitted claim
function makeClaimCard(claim) {
    const image = claim.image_path
        ? `/static/${claim.image_path}`
        : "";

    const status = String(
        claim.status || "pending"
    ).toLowerCase();

    return `
        <div class="card report-card">

            ${
                image
                ? `
                    <img
                        src="${safeText(image)}"
                        alt="${safeText(claim.item_name)}"
                        style="width:100%; max-width:250px;
                        height:180px; object-fit:cover;
                        border-radius:10px;"
                    >
                `
                : `<p class="muted">No photograph available.</p>`
            }

            <h3>${safeText(claim.item_name)}</h3>

            <p><strong>Claim ID:</strong> ${safeText(claim.claim_id)}</p>
            <p><strong>Item ID:</strong> ${safeText(claim.item_id)}</p>
            <p><strong>Category:</strong> ${safeText(claim.category)}</p>
            <p><strong>Brand:</strong> ${safeText(claim.brand || "Not specified")}</p>
            <p><strong>Colour:</strong> ${safeText(claim.colour || "Not specified")}</p>
            <p><strong>Location:</strong> ${safeText(claim.location)}</p>
            <p><strong>Submitted:</strong> ${safeText(claim.created_at)}</p>

            <p>
                <strong>Claim status:</strong>
                <span class="badge">
                    ${safeText(status.toUpperCase())}
                </span>
            </p>

        </div>
    `;
}


// Fetch and display My Claims
async function loadMyClaims() {
    const container = $("#claims-list");

    if (!container) return;

    container.innerHTML = `
        <div class="card">
            <p>Loading your claims...</p>
        </div>
    `;

    try {
        const response = await fetch("/api/my-claims");
        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || "Unable to load your claims."
            );
        }

        const claims = Array.isArray(data) ? data : [];

        if (claims.length === 0) {
            container.innerHTML = `
                <div class="card">
                    <h3>No claims submitted yet</h3>
                    <p>
                        When you claim a matching found item,
                        it will appear here.
                    </p>
                </div>
            `;

            return;
        }

        container.innerHTML = claims
            .map(claim => makeClaimCard(claim))
            .join("");

    } catch (error) {
        console.error("My Claims error:", error);

        container.innerHTML = `
            <div class="card">
                <h3>Unable to load your claims</h3>
                <p>${safeText(error.message)}</p>
            </div>
        `;
    }
}


// Submit a claim to Flask
async function submitClaim(itemId, button) {
    const privateAnswer = prompt(
        "Enter the private distinguishing detail of your lost item:"
    );

    if (privateAnswer === null) return;

    if (!privateAnswer.trim()) {
        alert("Please enter your private detail.");
        return;
    }

    const originalText = button.textContent;

    button.disabled = true;
    button.textContent = "Submitting...";

    try {
        const response = await fetch("/api/claims", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                item_id: itemId,
                private_answer: privateAnswer.trim()
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || "Unable to submit claim."
            );
        }

        alert(data.message);

        button.textContent = "Claim Submitted";

        await loadMyClaims();

    } catch (error) {
        alert(error.message);

        button.disabled = false;
        button.textContent = originalText;
    }
}


// Handle Claim This Item button clicks
document.addEventListener("click", function(event) {
    const button = event.target.closest(".claim-button");

    if (!button || button.disabled) return;

    const itemId = button.dataset.itemId;

    submitClaim(itemId, button);
});


/* ---------------- NOTIFICATIONS ---------------- */


// Display popup alert for a new notification
function showNotificationPopup(notification) {
    const popup = document.createElement("div");
    popup.className = "notification-popup";

    const heading = document.createElement("h3");
    heading.textContent = "New Notification!";

    const title = document.createElement("strong");
    title.textContent = notification.title || "CampusFind";

    const message = document.createElement("p");
    message.textContent = notification.message || "";

    const closeButton = document.createElement("button");
    closeButton.className = "btn teal";
    closeButton.textContent = "View Notifications";

    popup.appendChild(heading);
    popup.appendChild(title);
    popup.appendChild(message);
    popup.appendChild(closeButton);

    document.body.appendChild(popup);

    closeButton.addEventListener("click", () => {
        popup.remove();
        showTab("alerts");
    });

    // Automatically close after 8 seconds
    setTimeout(() => {
        popup.remove();
    }, 8000);
}


// Fetch and display student notifications
async function loadNotifications() {
    const container = $('[data-panel="alerts"]');

    if (!container) return;

    container.innerHTML = `
        <div class="card">
            <p>Loading notifications...</p>
        </div>
    `;

    try {
        const response = await fetch("/api/notifications");
        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || "Unable to load notifications."
            );
        }

        const notifications = Array.isArray(data) ? data : [];

        // Remember existing notification IDs.
        // This prevents old notifications from creating popups.
        notifications.forEach(notification => {
            knownNotificationIds.add(String(notification.id));
        });

        const unreadCount = notifications.filter(
            notification => !Boolean(notification.is_read)
        ).length;

        if (notifications.length === 0) {
            container.innerHTML = `
                <div class="card">
                    <h3>Notifications</h3>
                    <p>You don't have any notifications yet.</p>
                </div>
            `;

            return;
        }

        container.innerHTML = `
            <div class="card">
                <h3>Notifications</h3>

                <p>
                    You have
                    <strong>${unreadCount}</strong>
                    unread notification(s).
                </p>

                ${
                    unreadCount > 0
                    ? `
                        <button
                            class="btn teal"
                            id="markAllRead"
                        >
                            Mark All as Read
                        </button>
                    `
                    : ""
                }
            </div>

            ${notifications.map(notification => {
                const isRead = Boolean(notification.is_read);

                return `
                    <div class="card notification-card"
                         style="${isRead
                            ? "opacity:0.7;"
                            : "border-left:4px solid #14b8a6;"
                         }">

                        <h3>${safeText(notification.title)}</h3>

                        <p>${safeText(notification.message)}</p>

                        <p class="muted">
                            ${safeText(notification.created_at)}
                        </p>

                        <p>
                            <strong>
                                ${isRead ? "Read" : "Unread"}
                            </strong>
                        </p>

                        ${
                            !isRead
                            ? `
                                <button
                                    class="btn teal mark-read"
                                    data-notification-id="${safeText(notification.id)}"
                                >
                                    Mark as Read
                                </button>
                            `
                            : ""
                        }

                    </div>
                `;
            }).join("")}
        `;

    } catch (error) {
        console.error("Notifications error:", error);

        container.innerHTML = `
            <div class="card">
                <h3>Unable to load notifications</h3>
                <p>${safeText(error.message)}</p>
            </div>
        `;
    }
}


// Mark one notification as read
async function markNotificationRead(notificationId, button) {
    if (button) {
        button.disabled = true;
        button.textContent = "Updating...";
    }

    try {
        const response = await fetch(
            `/api/notifications/${encodeURIComponent(notificationId)}/read`,
            {
                method: "PATCH"
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || "Unable to update notification."
            );
        }

        await loadNotifications();

    } catch (error) {
        console.error("Mark notification read error:", error);
        alert(error.message);

        if (button) {
            button.disabled = false;
            button.textContent = "Mark as Read";
        }
    }
}


// Mark all notifications as read
async function markAllNotificationsRead(button) {
    if (button) {
        button.disabled = true;
        button.textContent = "Updating...";
    }

    try {
        const response = await fetch("/api/notifications/read-all", {
            method: "PATCH"
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || "Unable to mark all notifications as read."
            );
        }

        await loadNotifications();

    } catch (error) {
        console.error("Mark all notifications error:", error);
        alert(error.message);

        if (button) {
            button.disabled = false;
            button.textContent = "Mark All as Read";
        }
    }
}


// Handle notification button clicks
document.addEventListener("click", function(event) {
    const readButton = event.target.closest(".mark-read");

    if (readButton) {
        const notificationId = readButton.dataset.notificationId;

        markNotificationRead(notificationId, readButton);
        return;
    }

    const allButton = event.target.closest("#markAllRead");

    if (allButton) {
        markAllNotificationsRead(allButton);
    }
});


/* ---------------- AUTOMATIC NOTIFICATION CHECKING ---------------- */


// Check whether new notifications have arrived
async function checkNewNotifications() {
    try {
        const response = await fetch("/api/notifications");

        if (!response.ok) return;

        const notifications = await response.json();

        if (!Array.isArray(notifications)) return;

        // First check establishes the initial list.
        if (!notificationPollingStarted) {
            notifications.forEach(notification => {
                knownNotificationIds.add(String(notification.id));
            });

            notificationPollingStarted = true;
            return;
        }

        // Find notifications that are new
        const newNotifications = notifications.filter(notification => {
            const id = String(notification.id);

            return !knownNotificationIds.has(id);
        });

        // Remember new IDs and show popup alerts
        newNotifications.forEach(notification => {
            knownNotificationIds.add(String(notification.id));
            showNotificationPopup(notification);
        });

    } catch (error) {
        console.error("Automatic notification checking error:", error);
    }
}


// Start checking for new notifications every 10 seconds
function startNotificationChecking() {
    if (notificationTimer) return;

    // Establish initial notification list
    checkNewNotifications();

    notificationTimer = setInterval(() => {
        checkNewNotifications();
    }, 10000);
}


/* ---------------- STUDENT DASHBOARD DATA ---------------- */


// Fetch dashboard information from Flask
async function studentDashboard() {
    try {
        const response = await fetch("/api/dashboard");
        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || "Unable to load dashboard."
            );
        }

        const user = data.user;
        const reports = data.items || [];

        if (!user) {
            throw new Error("User information not found.");
        }

        // Display correct user name
        if ($("#welcome")) {
            $("#welcome").textContent =
                `Welcome, ${user.name}`;
        }

        // Display profile
        if ($("#profile")) {
            $("#profile").textContent =
                `Name: ${user.name} | Email: ${user.email} | Student ID: ${user.student_id}`;
        }

        // Calculate statistics
        const lost = reports.filter(
            item => item.item_type === "lost"
        ).length;

        const found = reports.filter(
            item => item.item_type === "found"
        ).length;

        const pending = reports.filter(
            item => item.status === "pending"
        ).length;

        // Display statistics
        if ($("#stats")) {
            $("#stats").innerHTML = makeStats([
                ["Total reported", reports.length],
                ["Lost items", lost],
                ["Found items", found],
                ["Pending reports", pending]
            ]);
        }

        // Display reports
        if ($("#mine")) {
            if (reports.length === 0) {
                $("#mine").innerHTML = `
                    <div class="card">
                        <h3>No reports yet</h3>
                        <p>
                            You haven't reported any lost or found items.
                        </p>
                        <a href="report_lost.html" class="btn teal">
                            Report Lost Item
                        </a>
                    </div>
                `;
            } else {
                $("#mine").innerHTML = reports
                    .map(item => makeReportCard(item))
                    .join("");
            }
        }

        // Load dashboard sections
        await loadSmartMatches();
        await loadMyClaims();
        await loadNotifications();

        // Start automatic notification checking
        startNotificationChecking();

    } catch (error) {
        console.error("Dashboard error:", error);

        if ($("#welcome")) {
            $("#welcome").textContent = "Unable to load dashboard";
        }

        toast(error.message, false);
    }
}


// Start dashboard
if ($("#mine")) {
    studentDashboard();
}
