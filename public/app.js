(async function () {
  const form = document.getElementById("form");
  const divisionsEl = document.getElementById("divisions");
  const poolsEl = document.getElementById("pools");
  const sportsEl = document.getElementById("sports");
  const counterEl = document.getElementById("counter");
  const msgEl = document.getElementById("msg");
  const submitBtn = document.getElementById("submit");
  const doneCard = document.getElementById("done");

  let config = { divisions: [], maxSports: 4 };
  let selectedDivision = null; // the chosen division object
  let selectedPool = null;
  const selectedSports = new Set();
  let MAX = 4;

  try {
    config = await (await fetch("/api/config")).json();
  } catch {
    showMsg("error", "Couldn't load the form. Refresh and try again.");
    return;
  }

  // --- Render category (division) cards ----------------------------------
  for (const d of config.divisions) {
    const accent = (d.pools[0] && d.pools[0].accent) || "#f5842a";
    const card = document.createElement("div");
    card.className = "pool";
    card.setAttribute("role", "radio");
    card.setAttribute("aria-checked", "false");
    card.tabIndex = 0;
    card.style.setProperty("--accent", accent);
    card.innerHTML = `
      <span class="check">✓</span>
      <span class="logo"><span class="monogram">${d.label[0]}</span></span>
      <div class="pname">${escapeHtml(d.label)}</div>
      <div class="phall">${d.pools.length} pools · ${d.sports.length} sports</div>`;

    const pick = () => {
      [...divisionsEl.children].forEach((c) => {
        c.classList.remove("selected");
        c.setAttribute("aria-checked", "false");
      });
      card.classList.add("selected");
      card.setAttribute("aria-checked", "true");
      setDivision(d);
    };
    card.addEventListener("click", pick);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
    });
    divisionsEl.appendChild(card);
  }

  // --- Switch the active division ----------------------------------------
  function setDivision(d) {
    selectedDivision = d;
    MAX = d.maxSports || config.maxSports || 4;
    selectedPool = null;
    selectedSports.clear();
    renderPools(d.pools);
    renderSports(d.sports);
    refreshSports();
    hideMsg();
  }

  // --- Render pools for the active division ------------------------------
  function renderPools(pools) {
    poolsEl.innerHTML = "";
    for (const p of pools) {
      const card = document.createElement("div");
      card.className = "pool";
      card.setAttribute("role", "radio");
      card.setAttribute("aria-checked", "false");
      card.tabIndex = 0;
      card.style.setProperty("--accent", p.accent);

      const inner = p.logo
        ? `<img src="/logos/${p.logo}" alt="${escapeHtml(p.name)}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'monogram',textContent:'${p.name[0]}'}))" />`
        : `<span class="monogram">${p.name[0]}</span>`;

      card.innerHTML = `
        <span class="check">✓</span>
        <span class="logo">${inner}</span>
        <div class="pname">${escapeHtml(p.name)}</div>
        <div class="phall">${escapeHtml(p.hall || "")}</div>`;

      const pick = () => {
        selectedPool = p.name;
        [...poolsEl.children].forEach((c) => {
          c.classList.remove("selected");
          c.setAttribute("aria-checked", "false");
        });
        card.classList.add("selected");
        card.setAttribute("aria-checked", "true");
      };
      card.addEventListener("click", pick);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
      });
      poolsEl.appendChild(card);
    }
  }

  // --- Render sports for the active division -----------------------------
  function renderSports(sports) {
    sportsEl.innerHTML = "";
    for (const s of sports) {
      const chip = document.createElement("div");
      chip.className = "sport";
      chip.tabIndex = 0;
      chip.dataset.sport = s;
      chip.innerHTML = `<span class="box"></span><span>${escapeHtml(s)}</span>`;

      const toggle = () => {
        if (selectedSports.has(s)) {
          selectedSports.delete(s);
        } else {
          if (selectedSports.size >= MAX) return;
          selectedSports.add(s);
        }
        refreshSports();
      };
      chip.addEventListener("click", toggle);
      chip.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
      });
      sportsEl.appendChild(chip);
    }
  }

  function refreshSports() {
    const full = selectedSports.size >= MAX;
    [...sportsEl.children].forEach((chip) => {
      const s = chip.dataset.sport;
      if (!s) return; // skip the hint placeholder
      const on = selectedSports.has(s);
      chip.classList.toggle("on", on);
      const box = chip.querySelector(".box");
      if (box) box.textContent = on ? "✓" : "";
      chip.classList.toggle("disabled", !on && full);
    });
    counterEl.innerHTML = `<b>${selectedSports.size}</b> / ${MAX} selected`;
    counterEl.classList.toggle("full", full);
  }

  // --- Submit ------------------------------------------------------------
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    hideMsg();

    const name = document.getElementById("name").value.trim();
    const roll = document.getElementById("roll").value.trim();

    if (!name) return showMsg("error", "Please enter your name.");
    if (!roll) return showMsg("error", "Please enter your roll number.");
    if (!selectedDivision) return showMsg("error", "Please pick a category (Men's or Women's).");
    if (!selectedPool) return showMsg("error", "Please pick your pool.");
    if (selectedSports.size === 0) return showMsg("error", "Pick at least one sport.");

    submitBtn.disabled = true;
    submitBtn.textContent = "Registering…";

    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          roll,
          category: selectedDivision.id,
          pool: selectedPool,
          sports: [...selectedSports]
        })
      });
      const data = await res.json();
      if (!res.ok) {
        showMsg("error", data.error || "Registration failed.");
        submitBtn.disabled = false;
        submitBtn.textContent = "Lock in my registration 🔥";
        return;
      }
      showSuccess(data);
    } catch {
      showMsg("error", "Network error. Please try again.");
      submitBtn.disabled = false;
      submitBtn.textContent = "Lock in my registration 🔥";
    }
  });

  function showSuccess(data) {
    form.style.display = "none";
    const chips = data.sports.map((s) => `<span class="chip">${escapeHtml(s)}</span>`).join("");
    const catLabel = data.categoryLabel || data.category || "";
    document.getElementById("summary").innerHTML = `
      <div class="row"><span class="k">Name</span><span class="v">${escapeHtml(data.name)}</span></div>
      <div class="row"><span class="k">Roll No.</span><span class="v">${escapeHtml(data.roll)}</span></div>
      <div class="row"><span class="k">Category</span><span class="v">${escapeHtml(catLabel)}</span></div>
      <div class="row"><span class="k">Pool</span><span class="v">${escapeHtml(data.pool)}</span></div>
      <div class="row"><span class="k">Sports</span><span class="chips">${chips}</span></div>`;
    doneCard.style.display = "block";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showMsg(type, text) {
    msgEl.className = "msg show " + type;
    msgEl.textContent = text;
  }
  function hideMsg() { msgEl.className = "msg"; }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  refreshSports();
})();
