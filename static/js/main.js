/* Shared code: navigation, sample data, API helper, cards and notifications */
const USE_API = true; // change to true once the Flask APIs exist

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
// Escape text before putting it inside HTML (prevents script injection)
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ICON_GLYPHS = {
  travel_explore: "⌖", menu: "☰", backpack: "🎒", calculate: "▦",
  water_bottle: "◉", menu_book: "▤", folder: "▰", inventory_2: "◇"
};
const icon = (name) => `<span class="icon" aria-hidden="true">${ICON_GLYPHS[name] || "◇"}</span>`;

/* SAMPLE DATA: public fields only. Never put private identifying details here. */
const item = (id, name, status, category, brand, colour, location, date, symbol) =>
  ({ id, name, status, category, brand, colour, location, date, symbol,
     description: `${colour} ${name.toLowerCase()} reported near ${location}.` });
const SAMPLE_ITEMS = [
  item(1, "Black Skybags Backpack", "Lost", "Bags", "Skybags", "Black", "Library", "2026-12-18", "backpack"),
  item(2, "Black Skybags Backpack", "Found", "Bags", "Skybags", "Black", "Reading Hall", "2026-12-19", "backpack"),
  item(3, "Scientific Calculator", "Found", "Electronics", "Casio", "Grey", "Block A", "2026-12-17", "calculate"),
  item(4, "Water Bottle", "Lost", "Accessories", "Milton", "Blue", "Canteen", "2026-12-16", "water_bottle"),
  item(5, "Data Structures Textbook", "Found", "Books", "Pearson", "Green", "Computer Lab", "2026-12-15", "menu_book"),
  item(6, "Certificate Folder", "Lost", "Documents", "Solo", "Red", "Main Gate", "2026-12-14", "folder"),
];

/* API helper used by every page */
async function api(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json();
}
const normalizeItem = (i) => ({
  ...i,
  name: i.name || i.item_name,
  status: i.item_type ? (i.item_type === "found" ? "Found" : "Lost") : i.status,
  date: i.date || i.item_date || i.created_at,
  image: i.image || (i.image_path ? `/static/${i.image_path}` : ""),
  symbol: i.symbol || "inventory_2"
});
const getItems = async () => (USE_API
  ? (await api("/api/recent-items")).map(normalizeItem)
  : SAMPLE_ITEMS);
const getItem = async (id) => (await getItems()).find((i) => String(i.id) === String(id));

const picture = (i, big = "") => `<div class="picture ${big}">${
  i.image ? `<img src="${esc(i.image)}" alt="${esc(i.name)}">` : icon(esc(i.symbol || "inventory_2"))}</div>`;
const badge = (status) => `<span class="badge ${status === "Lost" ? "lost" : "found"}">${esc(status)}</span>`;
const itemCard = (i) => `<article class="card lift">${picture(i)}${badge(i.status)}
  <h3>${esc(i.name || i.item_name)}</h3><p class="muted">${esc(i.location)}<br>Reported ${esc(i.date || i.item_date || i.created_at)}</p>
  <a class="btn outline" href="item_details.html?id=${encodeURIComponent(i.id)}">View Details&nbsp; →</a></article>`;

function toast(text, ok = true) {
  const box = $("#toast");
  box.textContent = text;
  box.className = ok ? "" : "bad";
  box.hidden = false;
  clearTimeout(box.timer);
  box.timer = setTimeout(() => (box.hidden = true), 4500);
}

/* Build the same navigation and footer on every page */
$("#nav").innerHTML = `<nav class="wrap nav"><a class="logo" href="index.html">${icon("travel_explore")} CampusFind</a>
  <button class="menu" aria-label="Menu" aria-expanded="false">${icon("menu")}</button>
  <div class="links"><a href="index.html">Home</a><a href="items.html">Browse Items</a>
  <a href="index.html#how">How It Works</a><a href="index.html#about">About</a><a href="login.html">Login</a>
  <a class="btn" href="report_lost.html">Report an Item</a></div></nav>`;
$("#foot").innerHTML = `<div class="wrap"><p><strong>CampusFind</strong> · Student-powered campus lost and found.</p>
  <a href="items.html">Browse</a><a href="report_lost.html">Report lost</a><a href="report_found.html">Report found</a>
  <a href="register.html">Register</a><a href="dashboard.html">Dashboard</a><a href="admin.html">Admin demo</a></div>`;
document.body.insertAdjacentHTML("beforeend", `<div id="toast" role="status" hidden></div>`);

$(".menu").addEventListener("click", (e) => {
  const open = $(".links").classList.toggle("open");
  e.currentTarget.setAttribute("aria-expanded", open);
});
$$(".links a").forEach((a) => a.addEventListener("click", () => $(".links").classList.remove("open")));

/* Item details page (only the item ID is kept in the URL) */
if ($("#details")) {
  const id = new URLSearchParams(location.search).get("id") || 2;
  getItem(id).then((i) => {
    if (!i) return ($("#details").innerHTML = `<p>Item not found. <a href="items.html">Browse items</a></p>`);
    const rows = [["category", "Category"], ["brand", "Brand"], ["colour", "Colour"], ["location", "Location"], ["date", "Date reported"]]
      .map(([key, label]) => `<p><strong>${label}:</strong> ${esc(i[key] || "Not specified")}</p>`).join("");
    const action = String(i.status || i.item_type).toLowerCase() === "found"
      ? `<button class="btn teal" id="open-claim">This Might Be My Item</button>`
      : `<a class="btn teal" href="report_found.html">I Found This Item</a>`;
    const publicItem = normalizeItem(i);
    $("#details").innerHTML = `<div class="split">${picture(publicItem, "big")}<div>${badge(publicItem.status)}
      <h1>${esc(publicItem.name)}</h1><p>${esc(i.description || "No public description provided.")}</p>${rows}<div class="row">${action}
      <a class="btn outline" href="dashboard.html#matches">View smart matches</a></div></div></div>`;
    $("#open-claim")?.addEventListener("click", () => {
      $("#item-id").value = i.id;
      $("#claim").showModal();
    });
  }).catch((err) => toast(err.message, false));
}
$("#close-claim")?.addEventListener("click", () => $("#claim").close());
