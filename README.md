# ParkShare

A web app for neighbours in a residential building to lend each other a parking spot for a short time (for example for a guest), without waiting for approval. The code also contains a larger multi-building prototype; see [STATUS.md](STATUS.md).

## Run locally

Requires Node.js.

```bash
npm install
cp .env.example .env.local   # optional; all values are placeholders
npm run dev                  # Express + Vite on http://localhost:3000
```

Other scripts: `npm run build` (production build to `dist/`), `npm start` (serve the build), `npm run lint` (TypeScript type-check), `npm run clean`.

Runtime data is written to `data/parkshare-store.json`. It can hold residents' personal data — do not commit it.

## Project docs

- [STATUS.md](STATUS.md) — what is built, what is a prototype, known issues
- [GOALS.md](GOALS.md) — **draft**, not yet approved by Maryam
- [ROADMAP.md](ROADMAP.md) — placeholder until the goals are approved
- [docs/project-brief.fa.md](docs/project-brief.fa.md) — Maryam's brief (Persian): goal, status, next step
- [docs/claude-code-prompt.md](docs/claude-code-prompt.md) — starter prompt and working rules for Claude Code (Persian)

---

## دربارهٔ این پروژه (فارسی)

<div dir="rtl" align="right">

ParkShare — اپ اشتراک جای پارک موقت برای ساکنان یک ساختمان.

هدف، وضعیت امروز، تصمیم‌های قطعی، قدم بعدی و کارهای منتظر: [`docs/project-brief.fa.md`](docs/project-brief.fa.md)

</div>
