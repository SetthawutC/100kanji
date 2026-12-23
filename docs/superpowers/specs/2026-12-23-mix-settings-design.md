# Custom Randomization Mix Settings Design

## Intent & Goal
Allow learners to customize the exact composition of each 100-word set across two dimensions simultaneously:
- **JLPT level distribution:** N3 / N2 / N1 (sum = 100), defaulting to **35 / 35 / 30** (70:30 emphasis on N3+N2 vs N1).
- **Kanji length distribution:** 1-kanji / 2-kanji / 3-kanji (sum = 100), defaulting to **25 / 50 / 25**.

Every set remains strictly **100 distinct words**. Non-goals: variable deck sizes (not 100), custom review count, or server-side sync.

## Constraints
- Verified vocabulary pool (`src/data/words.json`, 2,800 words) has at least 136 words in every `(level, length)` cell (smallest: N3 3-kanji = 136; totals: N3=718, N2=686, N1=1,396), so any combination summing to 100 per dimension is feasible.
- Existing notebooks in `localStorage` without `prefs.mix` must seamlessly default to `{ levels: { 3: 35, 2: 35, 1: 30 }, lengths: [25, 50, 25] }`.
- Cross-tab `localStorage` locking (`navigator.locks`) must keep mix updates and immediate rerolls atomic.

## Approaches Considered
1. **Manual inputs + steppers with live 100-total validation (Selected):** Each row has `−` / `+` (±5) buttons and direct numeric input (0–100), with a live sum indicator per group (`100 / 100`, `ขาดอีก X`, `เกิน X`) and a reset-to-default button. Saving requires both sums to equal 100. Predictable and easy to enter exact 3-way splits.
2. **Auto-balancing sliders (Rejected):** Automatically shifts other values when one changes to keep sum = 100, which makes dialing in three exact numbers frustrating.

## Design

### Data & Sampling (`src/study.js`)
- Export `DEFAULT_MIX = { levels: { 3: 35, 2: 35, 1: 30 }, lengths: [25, 50, 25] }` and `normalizeMix(mix)` to validate and fall back to defaults.
- Update `withDay`, `newSet`, and `drawSet` to accept word objects `{ kanji, level }` (from `words.json`) and optional `mix` (default `DEFAULT_MIX`).
- **3×3 cell allocation:** Compute proportional cell targets `ideal[i][j] = (L[i] * C[j]) / 100`, floor them, then distribute the small remaining row/column deficits (`r[i], c[j]`) to cells weighted by fractional remainder so row sums equal `L` and column sums equal `C` exactly.
- **Reviews (up to 10):** Filter eligible review words from the previous deck (`last.cards` excluding `last.reviews`), bucket by `(level, length)`, and sample up to 10 reviews proportionally within each cell's target `T[i][j]`. When switching abruptly to a non-overlapping mix (e.g., N1-only to N3-only), take as many matching reviews as available (0–10) and fill the rest with fresh words.
- **Fresh sampling per cell:** Fill `T[i][j] - rev[i][j]` fresh words using tiered fallback so narrow mixes (e.g. N3=100 & 3-kanji=100, pool 136) never crash:
  1. `!seen && !recent && !yesterday`
  2. Reset `seen` for that `(level, length)` cell, then `!yesterday && !recent`
  3. `!yesterday`
  4. Any remaining word in that cell not yet in the current deck.
- Shuffle the final 100 words with Web Crypto Partial Fisher–Yates.

### Persistence (`src/notebook.js`)
- Add `mix: DEFAULT_MIX` to `defaults.prefs` and normalize stored `prefs.mix` via `normalizeMix`.
- Pass `book.prefs.mix` into `withDay` and `newSet`.
- Expose `saveMix(mix, applyNow)` through the existing locked `mutate`: saves normalized `prefs.mix`, and when `applyNow` is true, atomically runs `newSet(..., 'reroll', mix)` in the same lock so the current set is replaced and the previous set is archived.

### Settings UI (`src/Cards.jsx`, `src/App.jsx`, `src/styles.css`)
- Extend `SettingsDialog` with a "ตั้งค่าการสุ่ม (100 คำ)" section containing:
  - Header + "ค่าเริ่มต้น" button.
  - **ระดับ JLPT** (`N3`, `N2`, `N1`) with colored dots, `−` / number input / `+`, and live `X / 100` status badge.
  - **จำนวนคันจิในคำ** (`1 ตัว`, `2 ตัว`, `3 ตัว`) with `−` / number input / `+`, and live `X / 100` status badge.
  - Two buttons: **บันทึกไว้ใช้ครั้งถัดไป** (saves without changing today's cards) and **บันทึกและสุ่มชุดใหม่** (saves and immediately rerolls today's set, archiving the previous one). Both disabled while either group sum ≠ 100.
- Update the info note inside `SettingsDialog` to display the currently active mix counts dynamically.
- Ensure modal scrolls cleanly on mobile (`overflow-y: auto`) without horizontal overflow.

### Verification
- Unit tests in `tests/study.test.js`: default 35/35/30 + 25/50/25 exact counts, custom mixes including extreme single-cell mixes (N3=100 & 3-kanji=100 across multiple draws), abrupt mix transitions (N1-only → N3-only), and invalid mix fallback.
- Playwright E2E tests in `tests/app.spec.js`: adjusting both groups in Settings, validation disabling save when ≠ 100, saving for next set vs saving and rerolling immediately, verifying rendered card counts match the chosen JLPT and length mix, persistence across reload, and mobile layout fit.
