# Project Status — ParkShare (`ParkShare`)

Last verified: 2026-12-04 (by reading the code on `main` at `de9d90c`; the app was not run and no tests were executed).

> **Scope (decided 2026-12-04): one building.** Maryam's brief ([`docs/project-brief.fa.md`](docs/project-brief.fa.md)) describes a simple tool for one residential building, and that is the goal (see [`GOALS.md`](GOALS.md)). The multi-building "federated network" code is a prototype and optional future scope. This file describes what the code does today.

## What It Is
A web app (React front end + one Express server) for sharing parking spots between neighbours. It has two layers in one codebase:

1. **Direct Neighbour Share** — the default page at `/`. Preset to one building ("Boston Residence", spot `boston-177`). Any neighbour can list their spot, and a guest/neighbour can book it instantly (no approval step), with fair-use limits per phone number / apartment unit. This is the part that matches the brief's single-building goal.
2. **Multi-building platform prototype** — behind login (`?login=1`, `/admin`, `?invite=…`): super admin, building managers, a resident roster ("whitelist") with invite links, a resident booking app with scored matching, a federation/privacy view and a WhatsApp bot. This is the "federated shared-resource network" described in the design spec pasted at `public/assets/aistudio/Paste_November_22__2026_-_4_47PM_23fd104d` (Persian).

## What Works Now
Built and wired to real server endpoints (`server.ts`, data saved to a JSON file):
- **Direct Neighbour Share** (`src/components/DirectNeighborShareView.tsx`, `/api/direct/*`): list spots, add your own spot (owner PIN), book instantly, cancel with a code, owner panel (pause, edit, delete), "thank you" counter, one-time availability windows, optional €/hour contribution for non-sharers. No login and no approval.
- **Accounts and roles**: first-run super-admin claim, manager registration, login/logout, password hashing (scrypt), bearer-token sessions.
- **Building manager** (`BuildingManagerView.tsx`): create/edit buildings, upload a resident roster (the "whitelist"), invite links, rotate building key, toggle spots, recall/relocate bookings, approve extended requests, load a Boston sample dataset.
- **Resident whitelist signup**: residents can register only through an invite link and only if their details match the manager's roster; mismatches are logged as blocked attempts.
- **Resident app + bookings** (`ResidentAppView.tsx`, `AvailabilityBookingsView.tsx`): booking via the scoring pipeline in `src/engines/coreEngine.ts` (policy, availability, compatibility, weighted ranking, schedule optimiser, atomic booking, owner recall, notifications). These are real deterministic TypeScript functions, not an AI service.
- **Super admin** (`SuperAdminView.tsx`): overview, create/suspend/delete managers, reset passwords, suspend residents, toggle a building's federation flag, delete direct spots.
- **Privacy actions**: delete my reservations, log a data export.
- **UI languages**: Dutch, English, Persian, Arabic, Turkish, Spanish (RTL for fa/ar); help guide and guided tour.

## What Is Half-Done
- **Prototype / simulated only:**
  - *Federation* — there is no second server and no network traffic between buildings. "Federation" is a flag and a privacy-view UI inside one server (`FederationPrivacyView.tsx`, `buildFederationPayload`).
  - *WhatsApp bot* — the in-app simulator (`/api/whatsapp/simulate`) runs the real bot engine against the real store. A live Meta WhatsApp Cloud API webhook exists in code but only works if the `WHATSAPP_*` secrets are set; nothing shows it was ever connected.
  - *City mobility, matching-engine visualiser, resource registry, design system, in-app acceptance test suite, neighbour invite view* — the components exist (`CityMobilityView.tsx`, `MatchingEngineView.tsx`, `ResourceRegistryView.tsx`, `DesignSystemView.tsx`, `AcceptanceSuiteView.tsx`, `NeighborInviteView.tsx`) but **none of them is imported anywhere**, so they are not reachable in the app.
  - *Gemini / AI* — `@google/genai` is a dependency and `metadata.json` declares server-side Gemini, but no code calls it.
- **Storage**: one JSON file (`data/parkshare-store.json`), no database. On a container host such as Cloud Run this file is not durable — data is lost when the instance restarts.
- **Sessions** are kept in memory: every server restart logs everyone out.
- **No automated tests** and no CI workflow. `npm run lint` (type-check) exists; it was not run for this check.
- The brief's "residents whitelist" exists only in the logged-in manager/resident flow. The default Direct Share page does **not** check the whitelist: anyone with the link can book or add a spot.

## Known Bugs / Security Notes
- **No secrets found** in the repository or its history (one commit). `.env.example` has only placeholders.
- **Personal data in code**: the default spot hardcodes the owner's first name and bay/floor number (`server.ts`, `createDefaultBoston177Spot`). `src/data/seedData.ts` contains realistic-looking Dutch names, phone numbers and e-mail addresses under a real landlord's name; they look invented but this was not confirmed.
- **`data/` is not in `.gitignore`.** Running the app locally creates `data/parkshare-store.json` with residents' names, phone numbers, unit numbers and plates; it could be committed by accident. (The file is not in the repo today.)
- **Public endpoints without rate limits**: `/api/direct/*` lets anyone add spots, book, and post "thanks" with no login, CAPTCHA or rate limiting, so spam is easy.
- A design document (the Persian architecture spec) sits in `public/`, so it is served publicly with the app.
- The package is still named `react-example` (AI Studio template).

## Tech Stack
- Front end: React 19, TypeScript, Vite 8, Tailwind CSS 4, Motion, Lucide icons, `qrcode.react`
- Back end: Express 4 run with `tsx` (`server.ts`), Node `crypto` (scrypt), JSON-file storage
- Optional: Meta WhatsApp Cloud API (env secrets), Google Analytics (`GA_MEASUREMENT_ID`)
- Origin: Google AI Studio template (see `.env.example`, `metadata.json`)

## Where Data / Images Live
- Runtime data: `data/parkshare-store.json` (created at first start; path can be changed with `DATA_DIR`; not in the repo)
- Seed / sample data: `src/data/seedData.ts`, `src/data/bostonSampleDataset.ts`
- Images: `src/assets/images/`, `public/assets/aistudio/`
- Design spec (Persian, pasted text): `public/assets/aistudio/Paste_November_22__2026_-_4_47PM_23fd104d`

## Live Link
- **Not verifiable from the repo.** No URL is in the code or docs, and there is no deploy workflow. `.env.example` suggests it was meant to run on Google AI Studio / Cloud Run.
- The brief says a link was sent to the building manager, so a deployment probably exists outside this repo. The portfolio (`maryamjaberi.github.io`) lists ParkShare as "Code only" with no live link.
- Needs Maryam: which URL was sent, and is it still up?
