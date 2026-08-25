(async function () {
  const form = document.getElementById("form");
  const poolsEl = document.getElementById("pools");
  const sportsEl = document.getElementById("sports");
  const counterEl = document.getElementById("counter");
  const msgEl = document.getElementById("msg");
  const submitBtn = document.getElementById("submit");
  const doneCard = document.getElementById("done");

  let config = { pools: [], sports: [], maxSports: 4 };
  let selectedPool = null;
  const selectedSports = new Set();

  try {
    config = await (await fetch("/api/config")).json();
  } catch {
    showMsg("error", "Couldn't load the form. Refresh and try again.");
    return;
  }
  const MAX = config.maxSports || 4;

  // --- Render pools ------------------------------------------------------
  for (const p of config.pools) {
    const card = document.createElement("div");
    card.className = "pool";
    card.setAttribute("role", "radio");
    card.setAttribute("aria-checked", "false");
    card.tabIndex = 0;
    card.style.setProperty("--accent", p.accent);

    const inner = p.logo
      ? `<img src="/logos/${p.logo}" alt="${p.name}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'monogram',textContent:'${p.name[0]}'}))" />`
      : `<span class="monogram">${p.name[0]}</span>`;

    card.innerHTML = `
      <span class="check">✓</span>
      <span class="logo">${inner}</span>
      <div class="pname">${p.name}</div>
      <div class="phall">${p.hall}</div>`;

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

  // --- Render sports -----------------------------------------------------
  for (const s of config.sports) {
    const chip = document.createElement("div");
    chip.className = "sport";
    chip.tabIndex = 0;
    chip.dataset.sport = s;
    chip.innerHTML = `<span class="box"></span><span>${s}</span>`;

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

  function refreshSports() {
    const full = selectedSports.size >= MAX;
    [...sportsEl.children].forEach((chip) => {
      const s = chip.dataset.sport;
      const on = selectedSports.has(s);
      chip.classList.toggle("on", on);
      chip.querySelector(".box").textContent = on ? "✓" : "";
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
    if (!selectedPool) return showMsg("error", "Please pick your pool.");
    if (selectedSports.size === 0) return showMsg("error", "Pick at least one sport.");

    submitBtn.disabled = true;
    submitBtn.textContent = "Registering…";

    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, roll, pool: selectedPool, sports: [...selectedSports] })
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
    document.getElementById("summary").innerHTML = `
      <div class="row"><span class="k">Name</span><span class="v">${escapeHtml(data.name)}</span></div>
      <div class="row"><span class="k">Roll No.</span><span class="v">${escapeHtml(data.roll)}</span></div>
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
