(function () {
  const statsEl = document.getElementById("stats");
  const divisionStatsEl = document.getElementById("divisionStats");
  const catFilterEl = document.getElementById("catFilter");
  const tbody = document.getElementById("tbody");
  const emptyEl = document.getElementById("empty");

  let allRegs = [];
  let activeFilter = "all"; // "all" | division id

  function showSkeleton() {
    statsEl.innerHTML = Array.from({ length: 4 })
      .map(() => `<div class="stat"><div class="skel" style="height:30px;width:50%"></div><div class="skel" style="height:11px;margin-top:9px"></div></div>`)
      .join("");
    divisionStatsEl.innerHTML = "";
  }

  async function load() {
    showSkeleton();
    const [stats, regs] = await Promise.all([
      fetch("/api/stats").then((r) => r.json()),
      fetch("/api/registrations").then((r) => r.json())
    ]);

    allRegs = regs;
    const divisions = stats.divisions || [];

    // Top stat tiles: overall total + one per division.
    statsEl.innerHTML =
      tile(stats.total, "Total Players", true) +
      divisions.map((d) => tile(d.total, d.label + " Players")).join("");

    // Per-division stat blocks (pool bars + sport bars).
    divisionStatsEl.innerHTML = divisions
      .map((d, i) => {
        const sortedSports = Object.fromEntries(
          Object.entries(d.perSport).sort((a, b) => b[1] - a[1])
        );
        return `
          <section class="panel" style="margin-top:24px;">
            <div class="step-head"><h2>${esc(d.label)} · ${d.total} player${d.total === 1 ? "" : "s"}</h2></div>
            <div class="grid-2">
              <div>
                <div class="step-head"><h2 style="font-size:15px;">By pool</h2></div>
                <div class="bars">${bars(d.perPool)}</div>
              </div>
              <div>
                <div class="step-head"><h2 style="font-size:15px;">By sport</h2></div>
                <div class="bars">${bars(sortedSports)}</div>
              </div>
            </div>
          </section>`;
      })
      .join("");

    // Category filter buttons for the table.
    const buttons = [{ id: "all", label: "All" }].concat(
      divisions.map((d) => ({ id: d.id, label: d.label }))
    );
    catFilterEl.innerHTML = buttons
      .map(
        (b) =>
          `<button class="btn btn-sm${activeFilter === b.id ? " primary" : ""}" data-filter="${b.id}">${esc(b.label)}</button>`
      )
      .join("");
    catFilterEl.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeFilter = btn.dataset.filter;
        catFilterEl.querySelectorAll("button").forEach((b) => b.classList.remove("primary"));
        btn.classList.add("primary");
        renderTable();
      });
    });

    renderTable();
  }

  function renderTable() {
    const rows = activeFilter === "all" ? allRegs : allRegs.filter((r) => r.category === activeFilter);
    if (!rows.length) {
      emptyEl.style.display = "block";
      tbody.innerHTML = "";
      return;
    }
    emptyEl.style.display = "none";
    tbody.innerHTML = rows
      .map((r, i) => {
        const chips = r.sports.map((s) => `<span class="pill">${esc(s)}</span>`).join(" ");
        return `<tr>
          <td>${i + 1}</td>
          <td>${esc(r.categoryLabel || r.category)}</td>
          <td><span class="nm">${esc(r.name)}</span></td>
          <td>${esc(r.roll)}</td>
          <td>${esc(r.pool)}</td>
          <td>${chips}</td>
          <td>${esc(fmtDate(r.created_at))}</td>
        </tr>`;
      })
      .join("");
  }

  function tile(n, label, isTotal) {
    return `<div class="stat${isTotal ? " is-total" : ""}"><div class="n">${n}</div><div class="l">${esc(label)}</div></div>`;
  }

  function fmtDate(s) {
    // stored as "YYYY-MM-DD HH:MM:SS" (UTC from SQLite). Show a friendly local-ish label.
    const d = new Date((s || "").replace(" ", "T") + "Z");
    if (isNaN(d)) return s;
    return d.toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  function bars(obj) {
    const max = Math.max(1, ...Object.values(obj));
    return Object.entries(obj)
      .map(([k, v]) => {
        const pct = Math.round((v / max) * 100);
        return `<div class="bar-row">
          <span>${esc(k)}</span>
          <span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span>
          <span class="val">${v}</span>
        </div>`;
      })
      .join("");
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  document.getElementById("refresh").addEventListener("click", load);
  load();
})();
