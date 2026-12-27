
document.addEventListener("DOMContentLoaded", async () => {

    const recent = document.getElementById("recent");

    if (!recent) return;

    try {

        const response = await fetch("/api/recent-items");
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Unable to load items.");
        }

        recent.replaceChildren();

        if (!Array.isArray(data) || data.length === 0) {
            recent.innerHTML = '<div class="card empty-state"><h3>No recent reports yet</h3><p class="muted">New reports from your campus will appear here.</p><a class="btn outline" href="items.html">Browse items</a></div>';
            return;
        }

        data.slice(0, 3).forEach((item) => {

            const card = document.createElement("article");
            card.className = "card lift recent-card";

            if (item.image_path) {
                const image = document.createElement("img");
                image.src = `/static/${item.image_path}`;
                image.alt = item.item_name;
                image.loading = "lazy";
                image.className = "recent-image";
                card.appendChild(image);
            } else {
                const placeholder = document.createElement("div");
                placeholder.className = "picture recent-placeholder";
                placeholder.setAttribute("aria-hidden", "true");
                placeholder.textContent = item.item_type === "found" ? "✓" : "⌕";
                card.appendChild(placeholder);
            }

            const badge = document.createElement("span");
            badge.className = `badge ${item.item_type === "found" ? "found" : "lost"}`;
            badge.textContent = item.item_type === "found" ? "FOUND" : "LOST";

            const heading = document.createElement("h3");
            heading.textContent = item.item_name;

            const category = document.createElement("p");
            category.className = "muted";
            category.textContent = `${item.category || "Other"} · ${item.location || "Location not specified"}`;

            const link = document.createElement("a");
            link.className = "btn outline";
            link.href = `item_details.html?id=${encodeURIComponent(item.id)}`;
            link.textContent = "View details →";

            card.append(
                badge,
                heading,
                category,
                link
            );

            recent.appendChild(card);

        });

    } catch (error) {

            recent.innerHTML = '<div class="card empty-state"><h3>Recent reports are unavailable</h3><p class="muted">Please try browsing the item list in a moment.</p></div>';
        console.error("Home page error:", error);

    }

});
