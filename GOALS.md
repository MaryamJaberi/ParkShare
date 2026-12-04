# Goals — ParkShare

> **DRAFT — proposed by Claude on 2026-12-04. Not approved by Maryam. Nothing here is a commitment until she approves it.**

## Proposed goal
A simple web app for **one residential building** where residents can lend a parking spot to each other for a short time (for example for a guest) **without waiting for anyone to approve it**, limited to residents on the building's whitelist. This is the goal in Maryam's own brief.

The larger multi-building "federated network" (managers, super admin, federation, WhatsApp bot, city mobility) already exists in the code as a prototype. In this draft it is **optional future scope**, not part of "done".

## Target user
- Residents of one building who own or rent a parking spot and sometimes leave it empty.
- Residents who need a spot for a few hours or days (guests, deliveries, temporary need).
- The building manager, only to keep the residents whitelist up to date.

## What "done" means
- One public link for the building. A resident can list a spot and another resident can book it in under a minute, with no approval step.
- Only residents on the building's whitelist can list or book.
- Bookings survive a server restart (data is kept somewhere durable).
- The link works and has been sent to the building manager, and the docs say where it runs.
- No personal data is in the repo or the logs.

## Success criteria
1. A resident on the whitelist completes a booking from the building link in **≤ 60 seconds** and **0 approval steps** (timed by hand on a phone).
2. **100%** of list/book attempts from people not on the whitelist are refused (tested with at least 5 non-whitelisted test entries).
3. **0** bookings lost after **3** server restarts in a row (create bookings, restart, count).
4. At least **3 real bookings** between residents of the building within **30 days** of the manager sharing the link.
5. **0** real names, phone numbers, plates or secrets in the repo (checked with a search before each merge).

## Questions for Maryam
1. **Which scope is the real goal?** (a) the simple tool for one building from your brief, or (b) the federated network for many buildings (managers, super admin, federation, WhatsApp bot, city mobility) that the code and the portfolio text describe? If (a), should the extra parts stay in the code as a showcase, be hidden, or be removed later?
2. Which link did you send to the building manager, where is it hosted (AI Studio / Cloud Run?), and did the building reply?
3. Should the public Direct Share page require the residents whitelist (today anyone with the link can book or add a spot), and who keeps the whitelist up to date?

## Based on
- `docs/project-brief.fa.md` (Maryam, 2026-12-03): goal, status, next steps.
- Reading the code on 2026-12-04: `server.ts`, `src/App.tsx`, `src/components/`, `src/engines/`, `src/data/`, `.env.example`, `metadata.json`.
- The Persian design spec pasted into `public/assets/aistudio/Paste_November_22__2026_-_4_47PM_23fd104d` (source of the federated-network scope).
- `STATUS.md` (rewritten on 2026-12-04 to match the code).
