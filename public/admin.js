(function () {
  const statsEl = document.getElementById("stats");
  const poolBars = document.getElementById("poolBars");
  const sportBars = document.getElementById("sportBars");
  const tbody = document.getElementById("tbody");
  const emptyEl = document.getElementById("empty");

  function showSkeleton() {
    statsEl.innerHTML = Array.from({ length: 6 })
      .map(() => `<div class="stat"><div class="skel" style="height:30px;width:50%"></div><div class="skel" style="height:11px;margin-top:9px"></div></div>`)
      .join("");
    const bars = Array.from({ length: 5 })
      .map(() => `<div class="bar-row"><span class="skel" style="height:13px"></span><span class="skel"></span><span></span></div>`)
      .join("");
    poolBars.innerHTML = bars;
    sportBars.innerHTML = bars;
  }

  async function load() {
    showSkeleton();
    const [stats, regs] = await Promise.all([
      fetch("/api/stats").then((r) => r.json()),
      fetch("/api/registrations").then((r) => r.json())
    ]);

    // Top stat tiles
    const pools = Object.keys(stats.perPool);
    statsEl.innerHTML =
      tile(stats.total, "Total Players", true) +
      pools.map((p) => tile(stats.perPool[p], p)).join("");

    // Pool bars
    renderBars(poolBars, stats.perPool);
    // Sport bars (sorted high → low)
    const sortedSports = Object.fromEntries(
      Object.entries(stats.perSport).sort((a, b) => b[1] - a[1])
    );
    renderBars(sportBars, sortedSports);

    // Table
    if (!regs.length) {
      emptyEl.style.display = "block";
      tbody.innerHTML = "";
    } else {
      emptyEl.style.display = "none";
      tbody.innerHTML = regs
        .map((r, i) => {
          const chips = r.sports.map((s) => `<span class="pill">${esc(s)}</span>`).join(" ");
          return `<tr>
            <td>${i + 1}</td>
            <td><span class="nm">${esc(r.name)}</span></td>
            <td>${esc(r.roll)}</td>
            <td>${esc(r.pool)}</td>
            <td>${chips}</td>
            <td>${esc(fmtDate(r.created_at))}</td>
          </tr>`;
        })
        .join("");
    }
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

  function renderBars(container, obj) {
    const max = Math.max(1, ...Object.values(obj));
    container.innerHTML = Object.entries(obj)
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
