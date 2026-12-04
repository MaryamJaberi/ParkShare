# Project Status — ParkShare

## What It Is
ParkShare is a federated shared-parking and community resource network for neighbors and residential buildings. Residents release and book parking spaces, building managers configure policies, and 7 matching engines pair requests with available spots while keeping community data sovereign.

## What Works Now
- Interactive multi-role React frontend covering Resident App, Building Manager, Direct Neighbor Share, Neighbor Invite, City Mobility, Resource Registry, Matching Engine, Federation Privacy, Super Admin, WhatsApp Bot Panel, and Design System views (`src/components/`).
- Core matching engine (`src/engines/coreEngine.ts`), WhatsApp bot simulation (`src/engines/whatsappBotEngine.ts`), and in-app acceptance test suite (`src/engines/acceptanceTests.ts`).
- Multi-language support (`src/i18n/translations.ts`, `nlDictionary.ts`, `extraLanguages.ts`, including localized Persian duration numerals).
- Express backend (`server.ts`) with JSON file persistence (`data/parkshare-store.json`) and optional Gemini integration.

## What Is Half-Done
- Backend persistence currently uses a local JSON store (`data/parkshare-store.json`) rather than a production database.
- Not yet deployed to a public live URL (currently code-only / local dev).
- WhatsApp bot and federation views are prototype/simulated engines rather than live production integrations.

## Known Bugs / Security Notes
- No hardcoded secrets found (`.env.example` only contains placeholder `MY_GEMINI_API_KEY`).
- `data/parkshare-store.json` is local runtime data; should be kept out of production secrets/PII.

## Tech Stack
- React, TypeScript, Vite, Tailwind CSS v4, Motion, Lucide React, `qrcode.react`
- Express (`server.ts`, `tsx`), `@google/genai`

## Where Data / Images Live
- Sample & seed datasets: `src/data/bostonSampleDataset.ts`, `src/data/seedData.ts`
- Runtime local store: `data/parkshare-store.json`
- Images & static assets: `src/assets/images/`, `public/`

## Live Link
- None yet (code-only; listed on https://maryamjaberi.github.io/)
