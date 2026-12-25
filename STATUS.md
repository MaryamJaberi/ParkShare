# Project Status — ParkShare (`ParkShare`)

Last verified: 2026-12-25, by reading the code, running the type-check, the build and `npm test`, trying the booking page and the owner panel in a browser, and read-only checks of the live copy.

> **Scope (decided 2026-12-04): one building.** Maryam's brief ([`docs/project-brief.fa.md`](docs/project-brief.fa.md)) describes a simple tool for one residential building, and that is the goal (see [`GOALS.md`](GOALS.md)). The multi-building "federated network" code is a prototype and optional future scope. This file describes what the code does today.

## What It Is
A web app (React front end + one Express server) for sharing parking spots between neighbours. It has two layers in one codebase:

1. **Direct Neighbour Share** — the default page at `/`. Preset to one building ("Boston Residence", spot `boston-177`). Any neighbour can list their spot, and a guest/neighbour can book it instantly (no approval step), with fair-use limits per phone number / apartment unit. This is the part that matches the brief's single-building goal.
2. **Multi-building platform prototype** — behind login (`?login=1`, `/admin`, `?invite=…`): super admin, building managers, a resident roster ("whitelist") with invite links, a resident booking app with scored matching, a federation/privacy view and a WhatsApp bot. This is the "federated shared-resource network" described in the design text in [`docs/design-spec.fa.md`](docs/design-spec.fa.md) (Persian).

## What Works Now
Built and wired to real server endpoints (`server.ts`, data saved to a JSON file):
- **Direct Neighbour Share** (`src/components/DirectNeighborShareView.tsx`, `/api/direct/*`): list spots, add your own spot (owner PIN), book instantly, cancel with a code, release a spot early or change the end time, owner panel (pause, edit all details, delete), "arrived" and "left" buttons, "thank you" counter, one-time availability windows, optional €/hour contribution for non-sharers. No login and no approval. A spot takes bookings only after its owner has set a PIN. The €/hour amount is only shown and recorded; the app takes no payments.
- **Arrived / left** (`src/components/MyBookingCard.tsx`, `POST /api/direct/bookings/:id/presence`): the guest's browser shows their booking at the top with one large button. "Left" frees the spot at once; a wrong tap can be undone for 10 minutes. Only the spot owner sees the times, in the owner panel. They are what people tapped, not a measurement.
- **Resident question and saved details**: the booking form asks whether the person lives in the building. The answer goes to the owner with the booking; it is not checked and does not block anyone. A person who said yes is not asked again in the same browser, and a Boston resident who signs in is not asked at all. Name, phone, unit, plate and this answer are remembered in the person's own browser for the next booking.
- **Accounts and roles**: super admin from the server settings (a first-run setup form exists for local development only), manager registration, login/logout, password hashing (scrypt), bearer-token sessions.
- **Building manager** (`BuildingManagerView.tsx`): create/edit buildings, upload a resident roster (the "whitelist"), invite links, renew the building code (a display label, not an encryption key), toggle spots, recall/relocate bookings, approve extended requests, load a Boston sample dataset.
- **Resident sign-up**: per building, the platform owner chooses "manager list only" (default) or "self-declared" (super admin, Buildings). With the list, details must match the manager's roster (spaces and dashes in a bay code, and 06 / 0031 / +31, do not matter); mismatches are logged as blocked attempts. With self-declaration, a person who is not on the list gives their name and ticks "I live in …". Nobody checks this. They are marked "self-declared" on the manager's list, can be revoked there, and cannot take over a bay that is already registered.
- **Resident app + bookings** (`ResidentAppView.tsx`, `AvailabilityBookingsView.tsx`): booking via the scoring pipeline in `src/engines/coreEngine.ts` (policy, availability, compatibility, weighted ranking, schedule optimiser, atomic booking, owner recall, notifications). These are real deterministic TypeScript functions, not an AI service.
- **Super admin** (`SuperAdminView.tsx`): overview, create/suspend/delete managers, reset passwords, suspend residents, toggle a building's federation flag, delete direct spots, download a full backup of the data file.
- **Privacy actions** (signed-in part): delete my reservations, export my data, log an export.
- **Limits**: public changes, sign-in and code checks are rate limited; the values are in the [README](README.md#data-and-limits).
- **Analytics**: Google Analytics, only when `GA_MEASUREMENT_ID` is set and the visitor agrees.
- **Tests**: `npm test` runs 15 integration tests against the real server.
- **UI languages**: Dutch, English, Persian, Arabic, Turkish, Spanish (RTL for fa/ar); help guide and guided tour.

## What Is Half-Done
- **Prototype / simulated only:**
  - *Federation* — there is no second server and no network traffic between buildings. "Federation" is a flag and a privacy-view UI inside one server (`FederationPrivacyView.tsx`, `buildFederationPayload`).
  - *WhatsApp bot* — the in-app simulator (`/api/whatsapp/simulate`) runs the real bot engine against the real store. A live Meta WhatsApp Cloud API webhook exists in code but only works if the `WHATSAPP_*` secrets are set; nothing shows it was ever connected.
  - *City mobility, matching-engine visualiser, resource registry, design system, in-app acceptance test suite, neighbour invite view* — the components exist (`CityMobilityView.tsx`, `MatchingEngineView.tsx`, `ResourceRegistryView.tsx`, `DesignSystemView.tsx`, `AcceptanceSuiteView.tsx`, `NeighborInviteView.tsx`) but **none of them is imported anywhere**, so they are not reachable in the app.
  - *Gemini / AI* — `@google/genai` is a dependency and `metadata.json` declares server-side Gemini, but no code calls it.
- **Storage**: one JSON file (`data/parkshare-store.json`), no database. On a container host such as Cloud Run this file is not durable — data is lost when the instance restarts. Only one copy of the server may use the file at a time.
- **Sessions** are kept in memory: every server restart logs everyone out.
- **No CI workflow**: the tests and the type-check run only by hand. No automated test covers the screens.
- **Retention**: a manager can choose a retention period, but nothing is deleted automatically yet.
- The brief's "residents whitelist" exists only in the logged-in manager/resident flow. The default Direct Share page does **not** check the whitelist: anyone with the link can book or add a spot.

## Known Issues
- **No resident check on Direct Share** (roadmap M1.3): anyone with the link can add a spot or book one. The booking form asks about it but does not check the answer.
- **Contact details stay until the spot is deleted.** A booking keeps the guest's name, phone, unit, plate, resident answer and arrived/left times. Cancelling does not erase them, and there is no button to erase them. The booking form says so.
- **The data file is not encrypted by the app.** Protection depends on the host.
- **Default spot**: the code still holds one building's name and bay number (roadmap M1.5).
- **Unused files served with the app**: ten screenshots and one illustration in `public/assets/aistudio/`. No code uses them; two look like third-party material.
- **Bookings in the signed-in part have times but no calendar date**: every booking counts as "today".
- **Texts in Arabic, Turkish and Spanish** are partly missing and then appear in English.
- No secrets were found in the repository. `.env.example` has only placeholders.

## Tech Stack
- Front end: React 19, TypeScript, Vite 8, Tailwind CSS 4, Motion, Lucide icons, `qrcode.react`
- Back end: Express 4 run with `tsx` (`server.ts`), Node `crypto` (scrypt), JSON-file storage
- Optional: Meta WhatsApp Cloud API (env secrets), Google Analytics (`GA_MEASUREMENT_ID`)
- Origin: Google AI Studio template (see `.env.example`, `metadata.json`)

## Where Data / Images Live
- Runtime data: `data/parkshare-store.json` (created at first start; path can be changed with `DATA_DIR`; not in the repo)
- Seed / sample data: `src/data/seedData.ts`, `src/data/bostonSampleDataset.ts`
- Images: `src/assets/images/`, `public/assets/aistudio/`
- Design spec (Persian, pasted text): `docs/design-spec.fa.md`

## Live Link
- A live copy is in use on Railway, with its data on a volume. The address is not listed here on purpose.
- Before the next deploy: set `SUPER_ADMIN_USERNAME` and `SUPER_ADMIN_PASSWORD`, point `DATA_DIR` to durable storage, and check `TRUST_PROXY_HOPS`.
- The portfolio (`maryamjaberi.github.io`) lists ParkShare as "Code only".
- Needs Maryam: which address was sent, and is it still up?
