/* Browse page: search, filters and sorting */
(async () => {
  const items = (await getItems()).map((item) => ({
    ...item,
    name: item.name || item.item_name,
    status: item.status || (item.item_type === "found" ? "Found" : "Lost"),
    date: item.date || item.item_date || item.created_at,
    image: item.image || (item.image_path ? `/static/${item.image_path}` : "")
  }));
  const [q, status, category, place, sort] = ["#q", "#status", "#category", "#location", "#sort"].map($);
  [...new Set(items.map((i) => i.location))].forEach((l) => place.add(new Option(l)));

  function draw() {
    const word = q.value.trim().toLowerCase();
    const list = items
      .filter((i) => `${i.name} ${i.brand} ${i.colour} ${i.description} ${i.location} ${i.category}`.toLowerCase().includes(word))
      .filter((i) => !status.value || i.status === status.value)
      .filter((i) => !category.value || i.category === category.value)
      .filter((i) => !place.value || i.location === place.value)
      .sort((a, b) => (sort.value === "old" ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));
    $("#results").innerHTML = list.map(itemCard).join("");
    $("#empty").hidden = list.length > 0;
  }
  [q, status, category, place, sort].forEach((el) => el.addEventListener("input", draw));
  draw();
})().catch((err) => toast(err.message, false));
