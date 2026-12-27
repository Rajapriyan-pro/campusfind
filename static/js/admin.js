
document.addEventListener("DOMContentLoaded", () => {
    loadAdminDashboard();

    document.getElementById("closeVerification")
        ?.addEventListener("click", () => {
            document.getElementById("verificationPanel").hidden = true;
        });
});


// ==========================================
// LOAD ADMIN DASHBOARD
// ==========================================

async function loadAdminDashboard() {
    try {
        const response = await fetch("/api/admin/dashboard");
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Unable to load dashboard");
        }

        const items = data.items || [];
        const claims = data.claims || [];
        displayAdminStats(items, claims);
        displayReports(items);
        displayClaims(claims);

    } catch (error) {
        console.error(error);
        alert(error.message);
    }
}


function displayAdminStats(items, claims) {
    const stats = document.getElementById("stats");
    if (!stats) return;

    const countStatus = (status) => claims.filter(
        claim => String(claim.status).toLowerCase() === status
    ).length;

    const metrics = [
        ["Total reports", items.length],
        ["Lost reports", items.filter(item => item.item_type === "lost").length],
        ["Found reports", items.filter(item => item.item_type === "found").length],
        ["Pending claims", countStatus("pending")],
        ["Approved claims", countStatus("approved")],
        ["Rejected claims", countStatus("rejected")]
    ];

    stats.innerHTML = metrics.map(([label, value]) => `
        <div class="card stat"><strong>${value}</strong>${escapeHTML(label)}</div>
    `).join("");
}


// ==========================================
// DISPLAY REPORTED ITEMS
// ==========================================

function displayReports(items) {
    const reports = document.getElementById("reports");

    reports.innerHTML = items.map(item => `
        <tr>
            <td>${escapeHTML(item.item_name)}</td>
            <td>${escapeHTML(item.item_type)}</td>
            <td>${escapeHTML(item.status)}</td>
            <td>${escapeHTML(item.created_at)}</td>
        </tr>
    `).join("");
}


// ==========================================
// DISPLAY CLAIMS
// ==========================================

function displayClaims(claims) {
    const table = document.getElementById("claims");

    table.innerHTML = claims.map(claim => `
        <tr>
            <td>${claim.claim_id}</td>
            <td>${escapeHTML(claim.item_name)}</td>
            <td>${escapeHTML(claim.claimant_name)}</td>
            <td>${escapeHTML(claim.status)}</td>
            <td>
                ${
                    claim.status === "pending"
                    ? `<button class="btn outline" onclick="viewClaim(${claim.claim_id})">
                        View Details
                       </button>`
                    : "Reviewed"
                }
            </td>
        </tr>
    `).join("");
}


// ==========================================
// VIEW PRIVATE VERIFICATION DETAILS
// ==========================================

async function viewClaim(claimId) {
    try {
        const response = await fetch(
            `/api/admin/claims/${claimId}`
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Could not load claim");
        }

        const claim = data.claim;

        document.getElementById("verificationDetails").innerHTML = `

            <h3>Claim #${claim.claim_id}</h3>

            <h4>Student Information</h4>

            <p>
                <strong>Name:</strong>
                ${escapeHTML(claim.claimant_name)}
            </p>

            <p>
                <strong>Email:</strong>
                ${escapeHTML(claim.claimant_email)}
            </p>

            <p>
                <strong>Student ID:</strong>
                ${escapeHTML(claim.claimant_student_id)}
            </p>

            <hr>

            <h4>Item Information</h4>

            <p>
                <strong>Item:</strong>
                ${escapeHTML(claim.item_name)}
            </p>

            <p>
                <strong>Category:</strong>
                ${escapeHTML(claim.category)}
            </p>

            <p>
                <strong>Brand:</strong>
                ${escapeHTML(claim.brand)}
            </p>

            <p>
                <strong>Colour:</strong>
                ${escapeHTML(claim.colour)}
            </p>

            <p>
                <strong>Location:</strong>
                ${escapeHTML(claim.location)}
            </p>

            <hr>

            <h4>Private Message Comparison</h4>

            <div class="card">
                <h4>1. Found Item Reporter's Message</h4>

                <p>
                    ${escapeHTML(claim.private_detail || "No private detail was provided when reporting this item.")}
                </p>
            </div>

            <div class="card">
                <h4>2. Claimant's Answer</h4>

                <p>
                    ${escapeHTML(claim.private_answer || "No answer provided.")}
                </p>
            </div>

            <hr>

            <h4>Automatic Comparison</h4>

            <p>
                ${
                    claim.private_match
                    ? "Answers match"
                    : "Answers do not match"
                }
            </p>

            ${
                claim.status === "pending"
                ? `
                    <button class="btn teal" onclick="decideClaim(${claim.claim_id}, 'approved')">
                        Approve Claim
                    </button>

                    <button class="btn danger" onclick="decideClaim(${claim.claim_id}, 'rejected')">
                        Reject Claim
                    </button>
                  `
                : `
                    <p>This claim has already been reviewed.</p>
                `
            }
        `;

        document.getElementById("verificationPanel").hidden = false;

    } catch (error) {
        console.error(error);
        alert(error.message);
    }
}


// ==========================================
// APPROVE OR REJECT CLAIM
// ==========================================

async function decideClaim(claimId, status) {

    if (!confirm(`Are you sure you want to ${status} this claim?`)) {
        return;
    }

    try {
        const response = await fetch(
            `/api/admin/claims/${claimId}`,
            {
                method: "PATCH",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    status: status
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Decision failed");
        }

        alert(data.message);

        document.getElementById("verificationPanel").hidden = true;

        await loadAdminDashboard();

    } catch (error) {
        console.error(error);
        alert(error.message);
    }
}


// ==========================================
// PREVENT HTML INJECTION
// ==========================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}
