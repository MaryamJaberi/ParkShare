# Goals — ParkShare

> **APPROVED by Maryam on 2026-12-04.** Roadmap: [ROADMAP.md](ROADMAP.md).

## Goal
A simple web app for **one residential building** — Maryam's own building — where residents can lend a parking spot to each other for a short time (for example for a guest) **without waiting for anyone to approve it**, limited to residents on the building's whitelist. Then get the **first real residents** of the building using it.

The larger multi-building "federated network" (managers, super admin, federation, WhatsApp bot, city mobility) already exists in the code as a prototype. It is **optional future scope**, not part of "done".

## Target user
- Residents of Maryam's building who own or rent a parking spot and sometimes leave it empty.
- Residents who need a spot for a few hours or days (guests, deliveries, temporary need).
- The whitelist keeper: Maryam for now; later the building management (after an admin handover).

## What "done" means
- One link for the building. A whitelisted resident can list a spot and another whitelisted resident can book it in under a minute, with no approval step.
- The booking page **requires the resident whitelist**: only residents on it can list or book (today the public Direct Share page does not check it — this is the next code change).
- The public endpoints are hardened: `/api/direct/*` is rate limited, `data/` is in `.gitignore`, and the pasted design spec is no longer served from `public/` (all three done 2026-12-24).
- Bookings survive a server restart (durable storage on a decided host), and the docs say where it runs.
- The first residents of the building are on the whitelist and have made a real booking.
- No personal data is in the repo, the issues or the logs (no resident names, phone numbers, plates or secrets).

## Success criteria
1. A resident on the whitelist completes a booking from the building link in **≤ 60 seconds** and **0 approval steps** (timed by hand on a phone).
2. **100%** of list/book attempts from people not on the whitelist are refused (tested with at least 5 non-whitelisted test entries).
3. **0** bookings lost after **3** server restarts in a row (create bookings, restart, count).
4. **≥ 5 residents** of the building on the whitelist and **≥ 1 real booking** between two residents; then **≥ 3 real bookings** in total.
5. Feedback collected from the first 3–5 residents who used it (short check: did it work, what was confusing).
6. **0** real names, phone numbers, plates or secrets in the repo or issues (checked with a search before each merge).

## Decisions (2026-12-04)
1. **Scope:** a single building (Maryam's own). The federated multi-building code is optional future scope; it stays in the code but is not part of "done".
2. **Status:** the link was sent to the building management, but no one has adopted it yet. Getting first users is now Maryam's own plan inside her building (whitelist of residents, a one-page Dutch/English flyer with a QR code for the lobby, a message in the building group chat, onboarding the first 3–5 neighbours, a feedback check).
3. **Whitelist** (changed on 2026-12-25 for Boston: people say that they live there and can then use the app; the list no longer blocks them. The goal, the "done" list and success criterion 2 above still describe the older rule): the booking page requires the resident whitelist. Maryam maintains the whitelist for now; later the building management takes it over through an admin screen (later work).
4. **Hardening before real users:** add `data/` to `.gitignore`; rate limit `/api/direct/*`; move the pasted design spec out of `public/assets/aistudio/` (via a PR); decide the host and use durable storage (a JSON file on Cloud Run does not persist). The first three were done on 2026-12-24; the host is still open.
5. **Privacy:** the repository goes private once its case-study page is on the portfolio site, but resident names are still kept out of issues and docs.

## Based on
- `docs/project-brief.fa.md` (Maryam, 2026-12-03): goal, status, next steps.
- Reading the code on 2026-12-04: `server.ts`, `src/App.tsx`, `src/components/`, `src/engines/`, `src/data/`, `.env.example`, `metadata.json`.
- The Persian design spec, now in `docs/design-spec.fa.md` (source of the federated-network scope).
- `STATUS.md` (rewritten on 2026-12-04 to match the code).
