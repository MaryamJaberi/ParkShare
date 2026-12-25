# Roadmap — ParkShare

> Approved goals: [GOALS.md](GOALS.md). Generated from the command-room plan. Progress figures are a snapshot from when this file was generated; the linked issues and milestones are always the live state.

> Effort is estimated in **work hours** (S = 1–4 h, M = 5–12 h, L = 13–30 h). There are **no calendar dates or deadlines**. Gantt axes show cumulative effort hours, i.e. sequence and relative size. % = closed issues ÷ all issues in the milestone. Red bars = tasks owned by Maryam (decisions, reviews, accounts).

## ParkShare

**Priority:** 4 · **Mode:** maintenance · **Progress:** ██░░░░░░░░ 23% (3/13 issues closed) · **Total effort:** 57 h

**Direction.** A simple parking-spot sharing link for one building (Maryam's own): whitelisted residents lend and book spots with no approval step. Next: the resident whitelist and durable storage, then first real users in the building; the federated multi-building code is optional future scope.

### Milestones

| Milestone | Effort | Done | Progress |
|---|---:|---:|---|
| M1 — Resident whitelist + hardening | 34 h | 7 h | ████░░░░░░ 43% (3/7) |
| M2 — First real users in Maryam's building | 13 h | 0 h | ░░░░░░░░░░ 0% (0/5) |
| M3 — Later: hand the whitelist over to building management | 10 h | 0 h | ░░░░░░░░░░ 0% (0/1) |

```mermaid
gantt
    title ParkShare (axis = effort hours, not dates)
    dateFormat X
    axisFormat %s h
    todayMarker off
    section M1 Resident whitelist + hardening
    Add `data/` to `.gitignore` (1h) :done, parkshareM11, 0, 1
    Move the pasted design spec out of `public/` (2h) :done, parkshareM12, 1, 3
    Require the resident whitelist on the Direct Sh… (10h) :parkshareM13, 3, 13
    Rate limit `/api/direct/*` (4h) :done, parkshareM14, 13, 17
    Remove personal data from defaults and seed data (3h) :parkshareM15, 17, 20
    Decide hosting and durable storage (2h) :crit, parkshareM16, 20, 22
    Implement durable storage on the chosen host an… (12h) :parkshareM17, 22, 34
    section M2 First real users in Maryam's building
    Build the resident whitelist for the building (3h) :crit, parkshareM21, 34, 37
    One-page Dutch/English flyer with QR code for t… (3h) :parkshareM22, 37, 40
    Message for the building group chat (1h) :parkshareM23, 40, 41
    Onboard the first 3–5 neighbours (4h) :crit, parkshareM24, 41, 45
    Feedback check with the first users (2h) :parkshareM25, 45, 47
    section M3 Later  hand the whitelist over to bu…
    Simple admin screen for building management to … (10h) :parkshareM31, 47, 57
```

### Done so far

- Direct Neighbour Share page with instant booking, owner PIN, cancel code and owner panel (`src/components/DirectNeighborShareView.tsx`, `/api/direct/*`)
- Manager roster (whitelist) with invite-link signup in the logged-in flow (`server.ts`)
- UI in Dutch, English, Persian and more
- Link sent to building management (not adopted yet)
- 2026-12-24: rate limits, access checks, safer data file, privacy texts that match the code, and integration tests (`npm test`)
- Goals approved: single-building scope

### Next (unblocked)

- `M1.3` [Require the resident whitelist on the Direct Share booking page](https://github.com/MaryamJaberi/ParkShare/issues/5) — 10 h, claude
- `M1.5` [Remove personal data from defaults and seed data](https://github.com/MaryamJaberi/ParkShare/issues/7) — 3 h, claude
- `M1.6` [Decide hosting and durable storage](https://github.com/MaryamJaberi/ParkShare/issues/8) — 2 h, maryam

### Blockers / waiting on Maryam

- Maryam: say which address the app runs on now, if any, and decide hosting with durable storage (M1.6)
- Building management has not adopted it yet — first users come from Maryam's own building
- `M1.6` [Decide hosting and durable storage](https://github.com/MaryamJaberi/ParkShare/issues/8)
- `M2.1` [Build the resident whitelist for the building](https://github.com/MaryamJaberi/ParkShare/issues/10)
- `M2.4` [Onboard the first 3–5 neighbours](https://github.com/MaryamJaberi/ParkShare/issues/13)

### M1 — Resident whitelist + hardening

_Only whitelisted residents can list or book on the building link, the public API is rate limited, no data or design docs leak, and bookings survive restarts (GOALS criteria 1, 2, 3, 6)._ · effort 34 h

| Task | Effort | Size | Owner | Depends on | State |
|---|---:|:-:|:-:|---|:-:|
| `M1.1` [Add `data/` to `.gitignore`](https://github.com/MaryamJaberi/ParkShare/issues/3) | 1 h | S | claude | — | ✅ |
| `M1.2` [Move the pasted design spec out of `public/`](https://github.com/MaryamJaberi/ParkShare/issues/4) | 2 h | S | claude | — | ✅ |
| `M1.3` [Require the resident whitelist on the Direct Share booking page](https://github.com/MaryamJaberi/ParkShare/issues/5) | 10 h | M | claude | [ParkShare#3](https://github.com/MaryamJaberi/ParkShare/issues/3) | ⬜ |
| `M1.4` [Rate limit `/api/direct/*`](https://github.com/MaryamJaberi/ParkShare/issues/6) | 4 h | S | claude | — | ✅ |
| `M1.5` [Remove personal data from defaults and seed data](https://github.com/MaryamJaberi/ParkShare/issues/7) | 3 h | S | claude | — | ⬜ |
| `M1.6` [Decide hosting and durable storage](https://github.com/MaryamJaberi/ParkShare/issues/8) | 2 h | S | maryam | — | ⬜ |
| `M1.7` [Implement durable storage on the chosen host and deploy](https://github.com/MaryamJaberi/ParkShare/issues/9) | 12 h | M | claude | [ParkShare#8](https://github.com/MaryamJaberi/ParkShare/issues/8), [ParkShare#5](https://github.com/MaryamJaberi/ParkShare/issues/5) | ⬜ |

### M2 — First real users in Maryam's building

_≥ 5 residents of Maryam's building are on the whitelist, the first real booking between two residents has happened, and feedback from the first 3–5 users is collected (GOALS criteria 4, 5)._ · effort 13 h

| Task | Effort | Size | Owner | Depends on | State |
|---|---:|:-:|:-:|---|:-:|
| `M2.1` [Build the resident whitelist for the building](https://github.com/MaryamJaberi/ParkShare/issues/10) | 3 h | S | maryam | [ParkShare#5](https://github.com/MaryamJaberi/ParkShare/issues/5), [ParkShare#9](https://github.com/MaryamJaberi/ParkShare/issues/9) | ⬜ |
| `M2.2` [One-page Dutch/English flyer with QR code for the lobby](https://github.com/MaryamJaberi/ParkShare/issues/11) | 3 h | S | both | [ParkShare#9](https://github.com/MaryamJaberi/ParkShare/issues/9) | ⬜ |
| `M2.3` [Message for the building group chat](https://github.com/MaryamJaberi/ParkShare/issues/12) | 1 h | S | both | [ParkShare#9](https://github.com/MaryamJaberi/ParkShare/issues/9) | ⬜ |
| `M2.4` [Onboard the first 3–5 neighbours](https://github.com/MaryamJaberi/ParkShare/issues/13) | 4 h | S | maryam | [ParkShare#10](https://github.com/MaryamJaberi/ParkShare/issues/10), [ParkShare#11](https://github.com/MaryamJaberi/ParkShare/issues/11), [ParkShare#12](https://github.com/MaryamJaberi/ParkShare/issues/12) | ⬜ |
| `M2.5` [Feedback check with the first users](https://github.com/MaryamJaberi/ParkShare/issues/14) | 2 h | S | both | [ParkShare#13](https://github.com/MaryamJaberi/ParkShare/issues/13) | ⬜ |

### M3 — Later: hand the whitelist over to building management

_Building management can keep the resident whitelist up to date themselves, so Maryam no longer maintains it._ · effort 10 h

| Task | Effort | Size | Owner | Depends on | State |
|---|---:|:-:|:-:|---|:-:|
| `M3.1` [Simple admin screen for building management to manage the whitelist](https://github.com/MaryamJaberi/ParkShare/issues/15) | 10 h | M | both | [ParkShare#14](https://github.com/MaryamJaberi/ParkShare/issues/14) | ⬜ |

