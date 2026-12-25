# ParkShare

A web app for neighbours in a residential building to lend each other a parking spot for a short time (for example for a guest), without waiting for approval. The code also contains a larger multi-building prototype; see [STATUS.md](STATUS.md).

## Run locally

Requires Node.js 20.11 or newer.

```bash
npm install
cp .env.example .env         # optional; all values are placeholders
npm run dev                  # Express + Vite on http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run build` | production build to `dist/` |
| `npm start` | serve the build |
| `npm run lint` | TypeScript type-check |
| `npm test` | start the server on a temporary data folder and test its API |
| `npm run clean` | remove `dist/` |

## Settings

All settings are environment variables; [.env.example](.env.example) lists them.

- `SUPER_ADMIN_USERNAME`, `SUPER_ADMIN_PASSWORD`: the platform owner account. Required on a live server; the first-run setup form works only in local development.
- `DATA_DIR`: folder for the data file (default `data/`). On a live host it must be durable storage.
- `TRUST_PROXY_HOPS`: number of proxies in front of the app (default `1`; use `0` when it is reached directly). The limits below depend on it.
- `GA_MEASUREMENT_ID`: optional Google Analytics, loaded only after the visitor agrees.

## Data and limits

Runtime data is written to `data/parkshare-store.json`. It holds residents' personal data: never commit it (`data/` is in `.gitignore`). The app does not encrypt this file. The guest's details in a Direct Share booking are erased 30 days after it ends (checked at start and every hour); the booking itself stays, without a name. A downloaded backup keeps the details, so delete old backup files yourself.

**Backup:** sign in at `/admin` and use "Full backup". It downloads the whole data file, including contact details and password hashes: keep it private. **Restore:** put the file at `DATA_DIR/parkshare-store.json` and restart the server.

| Limit | Value |
|---|---|
| Changes through `/api/direct/*` | 30 per visitor (IP address) in 10 minutes |
| Sign-in, registration and whitelist checks | 20 per visitor in 15 minutes |
| Wrong owner PINs and cancel codes, per spot | 8 per visitor in 15 minutes; 50 in total per hour |

The counters are in memory: they restart with the server and work for one running copy of it.

## Project docs

- [STATUS.md](STATUS.md) — what is built, what is a prototype, known issues
- [GOALS.md](GOALS.md) — goals (approved 2026-12-04)
- [ROADMAP.md](ROADMAP.md) — milestones and issues with effort estimates
- [PARTNERS.md](PARTNERS.md) — partner roles (Persian); none needed now
- [docs/project-brief.fa.md](docs/project-brief.fa.md) — Maryam's brief (Persian): goal, status, next step
- [docs/claude-code-prompt.md](docs/claude-code-prompt.md) — starter prompt and working rules for Claude Code (Persian)
- [docs/design-spec.fa.md](docs/design-spec.fa.md) — original design text for the multi-building network (Persian); background only, not the current goal

---

## دربارهٔ این پروژه (فارسی)

<div dir="rtl" align="right">

ParkShare — اپ اشتراک جای پارک موقت برای ساکنان یک ساختمان.

هدف، وضعیت امروز، تصمیم‌های قطعی، قدم بعدی و کارهای منتظر: [`docs/project-brief.fa.md`](docs/project-brief.fa.md)

</div>
