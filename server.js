const path = require("path");
const crypto = require("node:crypto");
const express = require("express");
const ExcelJS = require("exceljs");
const { DatabaseSync } = require("node:sqlite");
const { DIVISIONS, MAX_SPORTS } = require("./data");

const app = express();
const PORT = process.env.PORT || 3000;

// --- Database ------------------------------------------------------------
// Uses Node's built-in SQLite (node:sqlite, Node >= 22.5). No native build.
// SQLite file lives next to the app. On Render, point DB_PATH at the mounted
// disk (e.g. /var/data/inferno.db) so registrations survive restarts.
const DB_PATH = process.env.DB_PATH || path.join(__dirname, "inferno.db");
const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL;");
db.exec(`
  CREATE TABLE IF NOT EXISTS registrations (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    roll        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    category    TEXT NOT NULL DEFAULT 'mens', -- division id (mens / womens)
    pool        TEXT NOT NULL,
    sports      TEXT NOT NULL,            -- JSON array of sport names
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Migration: older databases (created before the Women's division) have no
// `category` column. Add it, defaulting existing rows to the Men's division.
const cols = db.prepare("PRAGMA table_info(registrations)").all();
if (!cols.some((c) => c.name === "category")) {
  db.exec("ALTER TABLE registrations ADD COLUMN category TEXT NOT NULL DEFAULT 'mens';");
}

// --- Division lookups (validation) --------------------------------------
const DIVISION_MAP = new Map(DIVISIONS.map((d) => [d.id, d]));
const DIVISION_LABEL = new Map(DIVISIONS.map((d) => [d.id, d.label]));
const POOL_SETS = new Map(DIVISIONS.map((d) => [d.id, new Set(d.pools.map((p) => p.name))]));
const SPORT_SETS = new Map(DIVISIONS.map((d) => [d.id, new Set(d.sports)]));

// --- Host authentication -------------------------------------------------
// The organizer console and all data/export endpoints are gated behind a
// single shared password (HTTP Basic Auth — the browser shows a login prompt).
// Set it on Render (or locally) via the ADMIN_PASSWORD env var. ADMIN_USER is
// optional and defaults to "host".
const ADMIN_USER = process.env.ADMIN_USER || "host";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "inferno26";
if (!process.env.ADMIN_PASSWORD) {
  console.warn(
    "\n[!] ADMIN_PASSWORD is not set — using the default local password \"inferno26\".\n" +
    "    Set ADMIN_PASSWORD before sharing the live URL, or the console is exposed.\n"
  );
}

// Constant-time string compare that doesn't leak length via early return.
function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function requireHost(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, encoded] = header.split(" ");
  if (scheme === "Basic" && encoded) {
    const decoded = Buffer.from(encoded, "base64").toString("utf8");
    const idx = decoded.indexOf(":");
    const user = decoded.slice(0, idx);
    const pass = decoded.slice(idx + 1);
    // Compare both fields (always run both to keep timing uniform).
    const okUser = safeEqual(user, ADMIN_USER);
    const okPass = safeEqual(pass, ADMIN_PASSWORD);
    if (okUser && okPass) return next();
  }
  res.setHeader("WWW-Authenticate", 'Basic realm="Inferno Organizer Console", charset="UTF-8"');
  return res.status(401).send("Authentication required.");
}

// Paths that must never be served without the host password. Note that
// admin.html / admin.js live in public/, so they'd otherwise be reachable
// through express.static below — this guard runs first and covers them.
function isProtected(p) {
  return (
    p === "/admin" ||
    p.startsWith("/admin/") ||
    p === "/admin.html" ||
    p === "/admin.js" ||
    p === "/api/registrations" ||
    p === "/api/stats"
  );
}

// --- Middleware ----------------------------------------------------------
app.use(express.json());
app.use((req, res, next) => (isProtected(req.path) ? requireHost(req, res, next) : next()));
app.use(express.static(path.join(__dirname, "public")));

// --- Public config (so frontend and server never drift) ------------------
app.get("/api/config", (req, res) => {
  res.json({ divisions: DIVISIONS, maxSports: MAX_SPORTS });
});

// --- Register ------------------------------------------------------------
app.post("/api/register", (req, res) => {
  const body = req.body || {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const roll = typeof body.roll === "string" ? body.roll.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  const pool = typeof body.pool === "string" ? body.pool.trim() : "";
  const sports = Array.isArray(body.sports) ? body.sports.map((s) => String(s).trim()) : [];

  // Validation
  if (!name) return res.status(400).json({ error: "Please enter your name." });
  if (!roll) return res.status(400).json({ error: "Please enter your roll number." });

  const division = DIVISION_MAP.get(category);
  if (!division) return res.status(400).json({ error: "Please pick a category (Men's or Women's)." });

  if (!POOL_SETS.get(category).has(pool)) {
    return res.status(400).json({ error: "Please pick a valid pool for your category." });
  }

  const uniqueSports = [...new Set(sports)];
  if (uniqueSports.length === 0) {
    return res.status(400).json({ error: "Pick at least one sport." });
  }
  if (uniqueSports.length > division.maxSports) {
    return res.status(400).json({ error: `You can pick at most ${division.maxSports} sports.` });
  }
  const sportSet = SPORT_SETS.get(category);
  for (const s of uniqueSports) {
    if (!sportSet.has(s)) return res.status(400).json({ error: `Unknown sport for this category: ${s}` });
  }

  const rollKey = roll.toUpperCase();

  // Enforce one registration per roll number (locked after first submit).
  const existing = db.prepare("SELECT roll FROM registrations WHERE roll = ?").get(rollKey);
  if (existing) {
    return res.status(409).json({
      error: `Roll number ${rollKey} has already registered. Registrations are final — contact an organizer if you need a change.`
    });
  }

  try {
    db.prepare(
      "INSERT INTO registrations (roll, name, category, pool, sports) VALUES (?, ?, ?, ?, ?)"
    ).run(rollKey, name, category, pool, JSON.stringify(uniqueSports));
  } catch (err) {
    if (err && /UNIQUE constraint failed/i.test(err.message || "")) {
      return res.status(409).json({
        error: `Roll number ${rollKey} has already registered.`
      });
    }
    console.error(err);
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }

  res.json({ ok: true, name, roll: rollKey, category, categoryLabel: division.label, pool, sports: uniqueSports });
});

// --- Admin data ----------------------------------------------------------
app.get("/api/registrations", (req, res) => {
  const rows = db
    .prepare("SELECT roll, name, category, pool, sports, created_at FROM registrations ORDER BY created_at DESC")
    .all()
    .map((r) => ({
      ...r,
      categoryLabel: DIVISION_LABEL.get(r.category) || r.category,
      sports: safeParse(r.sports)
    }));
  res.json(rows);
});

app.get("/api/stats", (req, res) => {
  const rows = db.prepare("SELECT category, pool, sports FROM registrations").all();

  const divisions = DIVISIONS.map((d) => {
    const perPool = Object.fromEntries(d.pools.map((p) => [p.name, 0]));
    const perSport = Object.fromEntries(d.sports.map((s) => [s, 0]));
    let total = 0;
    for (const r of rows) {
      if (r.category !== d.id) continue;
      total += 1;
      if (perPool[r.pool] !== undefined) perPool[r.pool] += 1;
      for (const s of safeParse(r.sports)) {
        if (perSport[s] !== undefined) perSport[s] += 1;
      }
    }
    return { id: d.id, label: d.label, total, perPool, perSport };
  });

  res.json({ total: rows.length, divisions });
});

// --- CSV export ----------------------------------------------------------
app.get("/admin/export.csv", (req, res) => {
  const rows = db
    .prepare("SELECT roll, name, category, pool, sports, created_at FROM registrations ORDER BY category, pool, name")
    .all();

  const header = ["Category", "Roll Number", "Name", "Pool", "Sports", "Registered At"];
  const lines = [header.map(csvCell).join(",")];
  for (const r of rows) {
    const sports = safeParse(r.sports).join("; ");
    const cat = DIVISION_LABEL.get(r.category) || r.category;
    lines.push([cat, r.roll, r.name, r.pool, sports, r.created_at].map(csvCell).join(","));
  }

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="inferno-registrations.csv"');
  res.send("﻿" + lines.join("\r\n")); // BOM so Excel reads UTF-8
});

// --- Excel export --------------------------------------------------------
app.get("/admin/export.xlsx", async (req, res) => {
  const rows = db
    .prepare("SELECT roll, name, category, pool, sports, created_at FROM registrations ORDER BY category, pool, name")
    .all();

  const wb = new ExcelJS.Workbook();
  wb.creator = "Freshers' Inferno '26";
  wb.created = new Date();

  // --- Sheet 1: all registrations (both divisions) ---
  const ws = wb.addWorksheet("Registrations", {
    views: [{ state: "frozen", ySplit: 1 }]
  });
  ws.columns = [
    { header: "#", key: "idx", width: 6 },
    { header: "Category", key: "category", width: 12 },
    { header: "Roll Number", key: "roll", width: 16 },
    { header: "Name", key: "name", width: 28 },
    { header: "Pool", key: "pool", width: 16 },
    { header: "Sports", key: "sports", width: 44 },
    { header: "Registered At", key: "created_at", width: 22 }
  ];
  rows.forEach((r, i) => {
    ws.addRow({
      idx: i + 1,
      category: DIVISION_LABEL.get(r.category) || r.category,
      roll: r.roll,
      name: r.name,
      pool: r.pool,
      sports: safeParse(r.sports).join(", "),
      created_at: r.created_at
    });
  });
  styleHeader(ws.getRow(1));
  ws.autoFilter = { from: "A1", to: "G1" };

  // --- Per-division sheets + summary ---
  const sum = wb.addWorksheet("Summary");
  sum.addRow(["Total registrations (all)", rows.length]);
  sum.getColumn(1).width = 26;
  sum.getColumn(2).width = 12;

  for (const d of DIVISIONS) {
    const divRows = rows.filter((r) => r.category === d.id);
    const perPool = Object.fromEntries(d.pools.map((p) => [p.name, 0]));
    const perSport = Object.fromEntries(d.sports.map((s) => [s, 0]));
    for (const r of divRows) {
      if (perPool[r.pool] !== undefined) perPool[r.pool] += 1;
      for (const s of safeParse(r.sports)) {
        if (perSport[s] !== undefined) perSport[s] += 1;
      }
    }

    // A dedicated sheet per division with just that division's players.
    const dws = wb.addWorksheet(d.label, { views: [{ state: "frozen", ySplit: 1 }] });
    dws.columns = [
      { header: "#", key: "idx", width: 6 },
      { header: "Roll Number", key: "roll", width: 16 },
      { header: "Name", key: "name", width: 28 },
      { header: "Pool", key: "pool", width: 16 },
      { header: "Sports", key: "sports", width: 44 },
      { header: "Registered At", key: "created_at", width: 22 }
    ];
    divRows.forEach((r, i) => {
      dws.addRow({
        idx: i + 1,
        roll: r.roll,
        name: r.name,
        pool: r.pool,
        sports: safeParse(r.sports).join(", "),
        created_at: r.created_at
      });
    });
    styleHeader(dws.getRow(1));
    dws.autoFilter = { from: "A1", to: "F1" };

    // Summary block for this division.
    sum.addRow([]);
    const headRow = sum.rowCount + 1;
    sum.addRow([`${d.label} — total`, divRows.length]);
    styleHeader(sum.getRow(headRow));
    sum.addRow(["By pool", "Count"]);
    for (const p of d.pools) sum.addRow([p.name, perPool[p.name]]);
    sum.addRow(["By sport", "Count"]);
    for (const s of d.sports) sum.addRow([s, perSport[s]]);
  }

  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="inferno-registrations.xlsx"'
  );
  await wb.xlsx.write(res);
  res.end();
});

// --- Page routes ---------------------------------------------------------
app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

// --- Helpers -------------------------------------------------------------
function safeParse(json) {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function styleHeader(row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF5842A" }
    };
    cell.alignment = { vertical: "middle" };
  });
}

function csvCell(value) {
  const s = String(value ?? "");
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

app.listen(PORT, () => {
  console.log(`Freshers' Inferno portal running at http://localhost:${PORT}`);
  console.log(`Admin dashboard at        http://localhost:${PORT}/admin`);
});
