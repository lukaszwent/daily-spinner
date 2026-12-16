# Daily Spinner

Single Page Application (SPA) for fair, gamified selection of the **Daily Standup** facilitator, featuring real-time synchronization (Firebase Firestore + offline local multi-tab demo mode), bilingual PL/EN UI, and three deterministic visualization modes.

## Key Features

- **Exponential Decay Weighting:** $W_i = d^{c_i}$ (default $d = 0.5$) with automatic `effectiveCount` normalization (separate from lifetime `pickCount`) to prevent floating-point underflow.
- **Multi-Step LIFO Undo:** Snapshot-backed `previousEffectiveCounts` restoration across normalizations, new joiners, and removed members.
- **3 Synchronized Visualization Modes:**
  1. **Wheel of Fortune** – Dynamic slice angles ($\theta_i = 360^\circ \cdot P_i$) on high-DPI HTML5 Canvas.
  2. **CS 2 Case** – 72-tile rarity tape roll with near-miss deceleration.
  3. **Marble Race (`matter-js`)** – Deterministic 2D Plinko obstacle course with weighted Multi-Marble allocation (1–8 marbles per person) and floating horizontal name badges.
- **Hybrid Storage (`RoomRepository`):** Uses **Firebase Firestore** (`runTransaction`, `onSnapshot`, Anonymous Auth, optional App Check) when `VITE_FIREBASE_*` variables are configured, or falls back automatically to **Local Mode** (`localStorage` + `BroadcastChannel` multi-tab sync).
- **Security & Moderation:** `nanoid(10)` room codes, `allow list: if false` Firestore rules (`firestore.rules`), 5-second spin cooldown, and optional 4-digit SHA-256 Moderator PIN lock.
- **Web Audio API Synthesizer:** Procedural wheel/tape ticks, marble clinks, and winner fanfare with persistent mute toggle.

## Quick Start

```bash
npm install
npm run dev
```

To connect Firebase Firestore, copy `.env.example` to `.env` and fill in your `VITE_FIREBASE_*` values. Deploy `firestore.rules` to your Firebase project.

## Verification Commands

```bash
npm run test       # Unit & integration tests (Vitest + React Testing Library)
npm run lint       # ESLint check
npm run build      # Strict TypeScript check + Vite production bundle
npm run test:e2e   # End-to-end browser tests (Playwright)
```
