# GEMINI.md – Daily Spinner Project Instructions

This file defines the project context, technical standards, and collaboration rules for the AI agent (Antigravity / Gemini) when developing the **Daily Spinner** application.

---

## 1. Project Goal

**Daily Spinner** is a Single Page Application (SPA) hosted on **GitHub Pages**, designed for fair, gamified selection of the Daily Standup facilitator.

- Real-time state synchronization is handled via **Firebase Firestore**.
- Team sessions are accessed via a unique code in the URL (`HashRouter`, e.g., `/#/room/k9X2mP4qL1`).
- The app supports 3 visualization modes switchable from a single menu: **Wheel of Fortune**, **CS 2 Case**, and **Marble Race** (`matter-js`).

---

## 2. Tech Stack

- **Frontend:** React 18+, TypeScript (strict mode), Vite
- **Routing:** `react-router-dom` (`HashRouter` – required for GitHub Pages)
- **Styling & UI:** Tailwind CSS, Lucide React, Radix UI / Headless UI (Dropdown Menu, Modals)
- **Backend (BaaS):** Firebase (Firestore, Anonymous Auth, App Check)
- **Animations & Physics:** GSAP / HTML5 Canvas (Wheel, CS2), `matter-js` (Marble Race)
- **Testing:** Vitest + React Testing Library (unit/integration), Playwright (E2E)

---

## 3. Core Domain Rules (Do Not Break!)

1. **Weighting Algorithm (Exponential Decay):**
   - Participant weight: $W_i = d^{c_i}$ (default $d = 0.5$).
   - Probability: $P_i = \frac{W_i}{\sum W_j}$.
   - **Normalization:** Always separate `pickCount` (statistics) from `effectiveCount` (weight). Whenever every active participant has `effectiveCount >= 1`, subtract the minimum value from all counters to prevent underflow.
2. **Undo Spin:**
   - Every spin must save a `previousEffectiveCounts` snapshot in the `history` subcollection.
   - The Undo operation must cleanly restore the state from before normalization.
3. **Synchronization & Determinism:**
   - Starting a spin must happen exclusively through `runTransaction()` in Firestore (protection against race conditions and double-clicks).
   - Animations (Wheel, CS2, Marbles) must use the shared `seed` stored in `currentSpin` so every participant sees the exact same spin outcome and progression.
4. **Security:**
   - Never allow `allow list` on the `rooms` collection in Firestore rules.
   - Generate room codes exclusively with `nanoid` (min. 10 characters).
   - Never commit keys or tokens other than `VITE_*` environment variables managed via `.env` and GitHub Secrets.

---

## 4. Workflow & Skills

Follow this cycle when working on this repository:

1. **Planning (`grill-me`):**
   - Before writing code for a new feature or major refactor, use the `grill-me` skill.
   - Ask questions one at a time, providing your own recommendation, until edge cases and architecture are clarified.
   - Do not generate production code before the plan is approved.
2. **Implementation (`tdd`):**
   - Write code using strict **TDD (Red -> Green -> Refactor)** with vertical slices.
   - Always start with 1 concrete test verifying behavior, then the minimal code to pass the test, and finally refactor.
   - Test behavior through public interfaces (especially weighting, normalization, and Undo logic); avoid excessive mocking.
3. **Using MCP:**
   - Use **`context7`** to check up-to-date library APIs (Firebase v10/v11, React Router, `matter-js`, Tailwind) instead of relying on memory.
   - Use **`playwright`** to verify UI behavior and animations in the browser after implementing larger changes.

---

## 5. Code Conventions

- **TypeScript:** Zero `any`. Keep Firestore document types (`RoomDocument`, `SpinHistoryEntry`) in `src/types/`.
- **Pure Domain Logic:** Extract the weighting algorithm, normalization, PRNG generator, and Undo logic as pure functions in `src/domain/`, completely independent of React and Firebase – this simplifies unit testing.
- **Commands (for verification before finishing a task):**
  - `npm run test` – unit tests (Vitest)
  - `npm run build` – TypeScript compilation and Vite bundle check
  - `npm run lint` – code style check
