# Freshers' Inferno '26 — Registration Portal

Player registration portal for **Freshers' Inferno '26** — IIT Kanpur Games & Sports Council.

Freshers register with their name and roll number, pick a **category** (Men's or
Women's), choose one of that category's pools, and select up to four sports. Each
category has its own pools and sport list:

- **Men's** — 5 pools (Kshatriyas, Aryans, Nawabs, Marathas, Bhishmas), 19 sports.
- **Women's** — 3 pools (Padmavati, Jodhabai, Laxmibai), 13 sports.

Organizers get a live dashboard with per-category / per-pool / per-sport counts,
a category filter on the player table, and CSV + Excel exports (the Excel file has
a combined sheet plus a dedicated sheet per category and a summary).

## Stack

- **Backend:** Node.js + Express, SQLite via Node's built-in `node:sqlite` (needs **Node ≥ 22.5** — no native build step).
- **Frontend:** plain HTML/CSS/JS, no framework.
- **Storage:** a single `inferno.db` SQLite file.

## Run locally

```bash
npm install
npm start
```

Then open:

- Registration form → http://localhost:3000
- Organizer dashboard → http://localhost:3000/admin
- CSV export → http://localhost:3000/admin/export.csv

## Pool logos

Drop the five logos into `public/logos/` with these exact names:

```
public/logos/aryans.png       (phoenix)
public/logos/nawabs.png       (blue crowned lion)
public/logos/marathas.png     (Shivaji Maharaj)
public/logos/kshatriyas.png   (horse rider)
```

**Bhishmas** has no logo on purpose — it shows a styled "B" emblem. Any pool whose
image file is missing falls back to a letter emblem automatically, so nothing breaks.

## Rules enforced (server-side)

- Name, roll number, category, pool, and **1–4 sports** are all required and validated.
- Pool and sport values must match the chosen category's official list (rejected otherwise) —
  e.g. a Women's-only pool can't be submitted under the Men's category, and a sport
  outside the category's list is rejected.
- **Roll number is unique** — once a roll number registers, it's locked and any
  re-submission is rejected. Registrations are final; changes go through an organizer.

## Organizer console password

The dashboard, the data APIs, and the CSV/Excel exports are all gated behind a
single shared **host password** (HTTP Basic Auth — the browser shows a login
prompt). The public registration form stays open.

- `ADMIN_PASSWORD` — the host password. **Set this before going live.** If it's
  unset, the app falls back to `inferno26` for local dev and prints a warning.
- `ADMIN_USER` — the login username (default `host`).

Run locally with your own password:

```bash
ADMIN_PASSWORD="your-secret" npm start
```

On Render, add `ADMIN_PASSWORD` (and optionally `ADMIN_USER`) as environment
variables under the service's **Environment** tab.

## Configuration / editing

- **Categories, pools & sports** live in [`data.js`](data.js) as the `DIVISIONS` array —
  the single source of truth used by both the server (validation) and the frontend
  (rendering). Add or edit a division/pool/sport there and everything downstream
  (form, dashboard, exports) follows.
- `PORT` — server port (default `3000`).
- `DB_PATH` — SQLite file location (default `./inferno.db`).

## Deploy to Render (free)

1. Push this folder to a GitHub repo.
2. On [Render](https://render.com): **New → Web Service**, connect the repo.
3. Settings:
   - **Build command:** `npm install`
   - **Start command:** `npm start`
   - **Instance type:** Free
4. To keep registrations across restarts/deploys, add a **Disk** (e.g. mount path
   `/var/data`) and set an env var **`DB_PATH=/var/data/inferno.db`**.
5. Deploy. Render gives you a public `https://…onrender.com` URL to share with freshers.

> Note: the `/admin` dashboard is protected by the host password (see
> **Organizer console password** above). Set a strong `ADMIN_PASSWORD` env var on
> Render before sharing the URL — the default `inferno26` is for local dev only.
