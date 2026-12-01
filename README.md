# FridgeBuddy MY – Smart Meal & Expiry Saver

A full-stack Next.js app for Malaysian students & families to cut food waste:
AI receipt/fridge scanning, zero-typing ingredient entry, expiry-sorted fridge,
equipment-constrained Malaysian recipe generation, and a savings impact tracker.

## Quick Start

1. Install Node.js 18+, then:
   ```
   npm install
   ```
2. Copy `.env.example` to `.env.local` and set your key:
   ```
   ILMU_API_KEY=your_key_here
   ```
   (Optional: `ILMU_API_BASE_URL`, `ILMU_MODEL`)
3. Run:
   ```
   npm run dev
   ```
4. Open http://localhost:3000

First visit pre-populates 4 sample items (expiring today, tomorrow, +3, +6 days)
so sorting/selection is visible immediately. All data persists in `localStorage`.

## AI Features (server-side only — key never reaches the browser)

- `POST /api/scan-ingredients` — vision scan of receipt/fridge photo, returns
  items with category + estimated expiry.
- `POST /api/generate-recipes` — 2 Malaysian recipes constrained to the chosen
  equipment (Full Kitchen / Rice Cooker Only / Air Fryer-Microwave) and style
  (Student 10-Min / Family / Halal-Friendly), prioritising items near expiry.
- `GET /api/ai-status` — health check used to show a "Demo mode" badge.

Without `ILMU_API_KEY`, quick-tap/manual/fridge flows work fully; scan and recipe
generation surface a friendly error instead.
