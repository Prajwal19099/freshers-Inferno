const path = require("path");
const crypto = require("node:crypto");
const express = require("express");
const ExcelJS = require("exceljs");
const { DatabaseSync } = require("node:sqlite");
const { POOLS, SPORTS, MAX_SPORTS } = require("./data");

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
    pool        TEXT NOT NULL,
    sports      TEXT NOT NULL,            -- JSON array of sport names
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const POOL_NAMES = new Set(POOLS.map((p) => p.name));
const SPORT_SET = new Set(SPORTS);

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
  res.json({ pools: POOLS, sports: SPORTS, maxSports: MAX_SPORTS });
});

// --- Register ------------------------------------------------------------
app.post("/api/register", (req, res) => {
  const body = req.body || {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const roll = typeof body.roll === "string" ? body.roll.trim() : "";
  const pool = typeof body.pool === "string" ? body.pool.trim() : "";
  const sports = Array.isArray(body.sports) ? body.sports.map((s) => String(s).trim()) : [];

  // Validation
  if (!name) return res.status(400).json({ error: "Please enter your name." });
  if (!roll) return res.status(400).json({ error: "Please enter your roll number." });
  if (!POOL_NAMES.has(pool)) return res.status(400).json({ error: "Please pick a valid pool." });

  const uniqueSports = [...new Set(sports)];
  if (uniqueSports.length === 0) {
    return res.status(400).json({ error: "Pick at least one sport." });
  }
  if (uniqueSports.length > MAX_SPORTS) {
    return res.status(400).json({ error: `You can pick at most ${MAX_SPORTS} sports.` });
  }
  for (const s of uniqueSports) {
    if (!SPORT_SET.has(s)) return res.status(400).json({ error: `Unknown sport: ${s}` });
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
      "INSERT INTO registrations (roll, name, pool, sports) VALUES (?, ?, ?, ?)"
    ).run(rollKey, name, pool, JSON.stringify(uniqueSports));
  } catch (err) {
    if (err && /UNIQUE constraint failed/i.test(err.message || "")) {
      return res.status(409).json({
        error: `Roll number ${rollKey} has already registered.`
      });
    }
    console.error(err);
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }

  res.json({ ok: true, name, roll: rollKey, pool, sports: uniqueSports });
});

// --- Admin data ----------------------------------------------------------
app.get("/api/registrations", (req, res) => {
  const rows = db
    .prepare("SELECT roll, name, pool, sports, created_at FROM registrations ORDER BY created_at DESC")
    .all()
    .map((r) => ({ ...r, sports: safeParse(r.sports) }));
  res.json(rows);
});

app.get("/api/stats", (req, res) => {
  const rows = db.prepare("SELECT pool, sports FROM registrations").all();
  const total = rows.length;

  const perPool = Object.fromEntries(POOLS.map((p) => [p.name, 0]));
  const perSport = Object.fromEntries(SPORTS.map((s) => [s, 0]));

  for (const r of rows) {
    if (perPool[r.pool] !== undefined) perPool[r.pool] += 1;
    for (const s of safeParse(r.sports)) {
      if (perSport[s] !== undefined) perSport[s] += 1;
    }
  }
  res.json({ total, perPool, perSport });
});

// --- CSV export ----------------------------------------------------------
app.get("/admin/export.csv", (req, res) => {
  const rows = db
    .prepare("SELECT roll, name, pool, sports, created_at FROM registrations ORDER BY pool, name")
    .all();

  const header = ["Roll Number", "Name", "Pool", "Sports", "Registered At"];
  const lines = [header.map(csvCell).join(",")];
  for (const r of rows) {
    const sports = safeParse(r.sports).join("; ");
    lines.push([r.roll, r.name, r.pool, sports, r.created_at].map(csvCell).join(","));
  }

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="inferno-registrations.csv"');
  res.send("﻿" + lines.join("\r\n")); // BOM so Excel reads UTF-8
});

// --- Excel export --------------------------------------------------------
app.get("/admin/export.xlsx", async (req, res) => {
  const rows = db
    .prepare("SELECT roll, name, pool, sports, created_at FROM registrations ORDER BY pool, name")
    .all();

  const wb = new ExcelJS.Workbook();
  wb.creator = "Freshers' Inferno '26";
  wb.created = new Date();

  // --- Sheet 1: all registrations ---
  const ws = wb.addWorksheet("Registrations", {
    views: [{ state: "frozen", ySplit: 1 }]
  });
  ws.columns = [
    { header: "#", key: "idx", width: 6 },
    { header: "Roll Number", key: "roll", width: 16 },
    { header: "Name", key: "name", width: 28 },
    { header: "Pool", key: "pool", width: 16 },
    { header: "Sports", key: "sports", width: 44 },
    { header: "Registered At", key: "created_at", width: 22 }
  ];
  rows.forEach((r, i) => {
    ws.addRow({
      idx: i + 1,
      roll: r.roll,
      name: r.name,
      pool: r.pool,
      sports: safeParse(r.sports).join(", "),
      created_at: r.created_at
    });
  });
  styleHeader(ws.getRow(1));
  ws.autoFilter = { from: "A1", to: "F1" };

  // --- Sheet 2: summary counts ---
  const perPool = Object.fromEntries(POOLS.map((p) => [p.name, 0]));
  const perSport = Object.fromEntries(SPORTS.map((s) => [s, 0]));
  for (const r of rows) {
    if (perPool[r.pool] !== undefined) perPool[r.pool] += 1;
    for (const s of safeParse(r.sports)) {
      if (perSport[s] !== undefined) perSport[s] += 1;
    }
  }

  const sum = wb.addWorksheet("Summary");
  sum.addRow(["Total registrations", rows.length]);
  sum.addRow([]);
  sum.addRow(["By pool", "Count"]);
  styleHeader(sum.getRow(3));
  for (const p of POOLS) sum.addRow([p.name, perPool[p.name]]);
  sum.addRow([]);
  const sportHeadRow = sum.rowCount + 1;
  sum.addRow(["By sport", "Count"]);
  styleHeader(sum.getRow(sportHeadRow));
  for (const s of SPORTS) sum.addRow([s, perSport[s]]);
  sum.getColumn(1).width = 24;
  sum.getColumn(2).width = 12;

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
