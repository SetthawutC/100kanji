# Custom Randomization Mix Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add user-configurable 100-word randomization settings for both JLPT levels (N3/N2/N1, default 35/35/30) and kanji lengths (1/2/3 chars, default 25/50/25) with live 100-total validation, atomic storage persistence, and E2E verification.

**Architecture:** Extend `src/study.js` to allocate exact 3×3 `(level, length)` quotas summing to both marginals (100 each) with up to 10 proportional reviews and 4-tier non-crashing fresh fallback. Persist `prefs.mix` in `src/notebook.js` under the existing `navigator.locks` storage serializer with an atomic `saveMix(mix, applyNow)` action. Add stepper/input controls and dual save actions to `SettingsDialog` in `src/Cards.jsx`, wired from `src/App.jsx` and styled in `src/styles.css`.

**Tech Stack:** React 19, Vite 8, Tailwind CSS 4, Node.js `node:test`, Playwright (Chromium).

**Spec:** `docs/superpowers/specs/2026-12-23-mix-settings-design.md`

## Global Constraints
- Every drawn set MUST contain exactly 100 distinct words.
- Default mix MUST be `levels: { 3: 35, 2: 35, 1: 30 }` and `lengths: [25, 50, 25]`.
- Pool entries come from `src/data/words.json` (2,800 words; minimum 136 words in any `(level, length)` bucket).
- Existing `localStorage` notebooks without `prefs.mix` MUST migrate seamlessly without altering already-drawn decks.
- All UI copy is in Thai matching existing tone; zero horizontal overflow on mobile viewports (`320px`, `390px`).
- Never expose or require `GEMINI_API_KEY` during tests or builds.

## Review Focus
1. Corrupted, partial, negative, fractional, or non-100-sum `mix` objects stored in `localStorage` -> `normalizeMix` MUST fall back cleanly to `DEFAULT_MIX` (pinned in Task 1 & Task 2).
2. Extreme single-cell mix (`N3=100` & `3-kanji=100`, pool=136) drawn repeatedly -> MUST never throw and always yield 100 unique words (pinned in Task 1).
3. Abrupt switch to a disjoint mix (`N1=100` -> `N3=100`) -> transition set draws 0 reviews and 100 fresh N3 words; subsequent set resumes 10 reviews (pinned in Task 1).
4. Legacy `localStorage` notebook without `prefs.mix` -> loads existing today deck untouched and uses `DEFAULT_MIX` on next draw (pinned in Task 2).
5. Clearing or typing out-of-range values (`""`, `-5`, `150`) into numeric inputs in `SettingsDialog` -> MUST clamp/parse cleanly without `NaN` and accurately disable save buttons when sum ≠ 100 (pinned in Task 3).

---

### Task 1: 2D Mix Sampling & Validation in `src/study.js`

**Files:**
- Modify: `src/study.js`
- Test: `tests/study.test.js`

**Interfaces:**
- Consumes: `src/data/words.json` word shape `{ kanji: string, level: 1 | 2 | 3 }`
- Produces:
  - `export const DEFAULT_MIX = { levels: { 3: 35, 2: 35, 1: 30 }, lengths: [25, 50, 25] }`
  - `export const DAILY_MIX = DEFAULT_MIX.lengths`
  - `export function isValidMix(mix): boolean`
  - `export function normalizeMix(mix): { levels: { 3: number, 2: number, 1: number }, lengths: [number, number, number] }`
  - `export function withDay(state, day, pool, mix = DEFAULT_MIX)`
  - `export function newSet(state, day, pool, action, mix = DEFAULT_MIX)`

- [ ] **Step 1: Update and add failing unit tests in `tests/study.test.js`**

Update `pool` in `tests/study.test.js` to load `src/data/words.json` (`words.map(({kanji, level}) => ({kanji, level}))` with a `levelByKanji` lookup map), update existing assertions to check both length `[25, 50, 25]` and default JLPT `[35, 35, 30]` counts, and add tests for:
- `normalizeMix` / `isValidMix`: valid custom mix passes; missing/negative/decimal/non-100-sum falls back to `DEFAULT_MIX`.
- Custom 2D mix (`levels: {3: 60, 2: 30, 1: 10}`, `lengths: [40, 40, 20]`): 100 distinct words matching exact level and length totals across multiple draws with 10 reviews.
- Extreme narrow mix (`levels: {3: 100, 2: 0, 1: 0}`, `lengths: [0, 0, 100]`): 20 consecutive draws never throw, always return 100 unique N3 3-kanji words.
- Disjoint mix switch (`N1=100` -> `N3=100` -> `N3=100`): transition draw has 0 reviews and 100 N3 words; next draw has 10 reviews and 100 N3 words.

- [ ] **Step 2: Run unit tests to verify failure**

Run: `npm test`
Expected: FAIL (`DEFAULT_MIX`, `normalizeMix`, `isValidMix` not exported / JLPT counts not enforced).

- [ ] **Step 3: Implement 2D mix allocation and tiered sampling in `src/study.js`**

- Export `DEFAULT_MIX`, `DAILY_MIX`, `isValidMix(mix)`, `normalizeMix(mix)`.
- Add `allocateGrid(levels, lengths)`:
  - Let `L = [levels[3], levels[2], levels[1]]` and `C = lengths`.
  - Compute `ideal[i][j] = (L[i] * C[j]) / 100` and `grid[i][j] = Math.floor(ideal[i][j])`.
  - Compute row deficits `r[i]` and column deficits `c[j]`. While any deficit remains, collect all `(i, j)` with `r[i] > 0 && c[j] > 0`, pick among those with the largest fractional remainder `ideal[i][j] - grid[i][j]` (breaking ties randomly with `randomIndex`), increment `grid[i][j]` and decrement `r[i]`, `c[j]`.
- Update `drawSet(state, pool, mix = DEFAULT_MIX)`:
  - Normalize `mix` with `normalizeMix(mix)` and build `grid = allocateGrid(...)`.
  - Bucket `pool` into 3×3 `buckets[i][j]` (level index 0=N3, 1=N2, 2=N1; length index 0=1-char, 1=2-char, 2=3-char).
  - For reviews (when `last` exists): bucket eligible previous words (`last.cards` not in `last.reviews`, present in `pool`) into `cand[i][j]`. Pick up to 10 review slots across cells `(i, j)` with `revCount[i][j] < Math.min(cand[i][j].length, grid[i][j])`, selecting weighted by `grid[i][j] - revCount[i][j]` using `randomIndex`. Sample `revCount[i][j]` words from each `cand[i][j]`.
  - For each cell `(i, j)`, draw `quota = grid[i][j] - revCount[i][j]` fresh words via tiered fallback (never duplicating within the current deck):
    1. `!seen && !recent && !yesterday`
    2. If insufficient, delete `buckets[i][j]` from `seen`, then pick from `!yesterday && !recent`
    3. If still insufficient, pick from `!yesterday`
    4. If still insufficient, pick from remaining words in `buckets[i][j]` not yet picked or reviewed.
    Add all drawn fresh words to `seen`.
  - Shuffle `[...fresh, ...reviews]` with `sample(..., 100)` and return `{ seen: [...seen], deck: { cards, reviews, order } }`.

- [ ] **Step 4: Run unit tests to verify they pass**

Run: `npm test`
Expected: PASS (all unit tests green).

- [ ] **Step 5: Commit Task 1**

```bash
git add src/study.js tests/study.test.js
git commit -m "feat: support customizable JLPT and kanji length mix in sampling"
```

---

### Task 2: Persist Mix Settings & Atomic Apply in `src/notebook.js`

**Files:**
- Modify: `src/notebook.js`
- Test: `tests/study.test.js` (or notebook integration checked in Task 3 Playwright tests)

**Interfaces:**
- Consumes: `DEFAULT_MIX`, `normalizeMix`, `withDay`, `newSet` from `./study.js`
- Produces:
  - `useNotebook()` additionally returns `saveMix(mix, applyNow = false)`
  - `book.prefs.mix` always normalized to `{ levels: {3, 2, 1}, lengths: [c1, c2, c3] }`

- [ ] **Step 1: Update `src/notebook.js` to store and apply `prefs.mix`**

- Pass `pool = words.map(({kanji, level}) => ({kanji, level}))` (using `words.length` / `words.map(w => w.kanji)` for `translatedCount` and `vocabularyCount`).
- Include `mix: DEFAULT_MIX` in `defaults.prefs`.
- In `normalizeBook(saved)`: normalize `prefs.mix` with `normalizeMix(source.prefs?.mix)`.
- Pass `current.prefs.mix` into `withDay` inside `readStored`, `openNotebook`, `mutate`, `sync`, and `checkDay`.
- Pass `b.prefs.mix` into `newSet` inside `changeSet`.
- Add `saveMix(nextMix, applyNow = false)`:
  - Normalize `clean = normalizeMix(nextMix)`.
  - Inside `mutate((b, date) => ...)`, update `prefs: { ...b.prefs, mix: clean }`; if `applyNow` is true, return `newSet(updated, date, pool, 'reroll', clean)` atomically in the same lock so the current deck is replaced and archived.

- [ ] **Step 2: Run unit tests and build to verify compatibility**

Run: `npm test` and `npm run build`
Expected: PASS and clean build.

- [ ] **Step 3: Commit Task 2**

```bash
git add src/notebook.js
git commit -m "feat: persist mix preferences and support atomic save-and-reroll"
```

---

### Task 3: Mix Settings UI, Copy Updates & Playwright E2E Tests

**Files:**
- Modify: `src/Cards.jsx`
- Modify: `src/App.jsx`
- Modify: `src/styles.css`
- Modify: `README.md`
- Modify: `tests/app.spec.js`

**Interfaces:**
- Consumes: `DEFAULT_MIX`, `isValidMix` from `./study.js`; `saveMix` from `useNotebook()` in `src/App.jsx`
- Produces: Updated `SettingsDialog({ prefs, toggle, saveMix, close })` with interactive JLPT + length mix controls

- [ ] **Step 1: Write failing Playwright E2E test in `tests/app.spec.js`**

Add a Playwright test `'customize JLPT and length mix in settings with validation and immediate reroll'` covering:
- Open `ตั้งค่า`, verify default values (`N3=35`, `N2=35`, `N1=30`; `1 ตัว=25`, `2 ตัว=50`, `3 ตัว=25`) and both totals show `100 / 100`.
- Clear an input to `""` and enter invalid sum (e.g. set N3 to `50` so total is `115`): verify status shows `เกิน 15`, no `NaN`, and both save buttons (`บันทึกไว้ใช้ครั้งถัดไป` and `บันทึกและสุ่มชุดใหม่`) are disabled.
- Set a valid custom mix: `N3=60, N2=40, N1=0` and `1 ตัว=30, 2 ตัว=50, 3 ตัว=20`.
- Click `บันทึกไว้ใช้ครั้งถัดไป`: verify today's current cards did NOT change, then click `ชุดถัดไป` and verify the new deck has exact counts (`N3=60, N2=40, N1=0` and lengths `[30, 50, 20]`).
- Open `ตั้งค่า` again, click `ค่าเริ่มต้น`, then set `N3=100, N2=0, N1=0` and `1 ตัว=20, 2 ตัว=60, 3 ตัว=20`, click `บันทึกและสุ่มชุดใหม่`: verify today's cards immediately update to 100 N3 cards with lengths `[20, 60, 20]`, old set is archived in `ประวัติ`, and reload preserves the saved mix in Settings.
- Also verify existing `browse and save` test expects default JLPT mix `[35, 35, 30]` and length `[25, 50, 25]`, and verify mobile settings dialog fits within `390px` viewport without horizontal scroll.

- [ ] **Step 2: Run Playwright test to verify failure**

Run: `$env:CHROMIUM_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe"; npm run test:ui`
Expected: FAIL on the new mix settings test.

- [ ] **Step 3: Implement mix settings UI in `src/Cards.jsx`, wire in `src/App.jsx`, style in `src/styles.css`, and update `README.md`**

- In `src/App.jsx`: pass `saveMix={notebook.saveMix}` into `SettingsDialog`.
- In `src/Cards.jsx`:
  - Add local draft state initialized from `prefs.mix` (`levels` and `lengths`).
  - Helper `clampCount(value)` parses integers safely (empty/NaN -> `0`, clamped `0..100`).
  - Render "ตั้งค่าการสุ่ม (100 คำ)" section with header + `ค่าเริ่มต้น` button (`DEFAULT_MIX`).
  - Render two groups (`ระดับ JLPT`: N3, N2, N1 with colored dots `.lvl3/.lvl2/.lvl1`; `จำนวนคันจิในคำ`: 1 ตัว, 2 ตัว, 3 ตัว), each with live sum status (`100 / 100`, `ขาดอีก X`, `เกิน X`), `−` button (−5, min 0), `<input type="number" min="0" max="100" inputMode="numeric">`, and `+` button (+5, max 100) with clear `aria-label`s (e.g., `จำนวนคำ N3`, `ลด N3`, `เพิ่ม N3`, `จำนวนคำคันจิ 1 ตัว`, etc.).
  - Render two action buttons:
    - `บันทึกไว้ใช้ครั้งถัดไป` (disabled if `!valid || !changed`; calls `saveMix(draft, false)` and `close()`).
    - `บันทึกและสุ่มชุดใหม่` (disabled if `!valid`; calls `saveMix(draft, true)` and `close()`).
  - Update `.note` summary in `SettingsDialog` to display active `prefs.mix` dynamically.
- In `src/styles.css`: style `.mix-settings`, `.mix-group`, `.mix-row`, `.mix-stepper`, `.mix-total` (valid/invalid states), `.mix-actions`, and ensure `dialog` scrolls smoothly vertically on small screens without horizontal overflow.
- In `README.md`: document the default 70:30 (`N3 35 / N2 35 / N1 30`) and `25 / 50 / 25` settings and how to customize them in the Settings dialog.

- [ ] **Step 4: Run full verification suite**

Run:
- `npm test`
- `$env:CHROMIUM_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe"; npm run test:ui`
- `npm run build`
Expected: All unit tests, all Playwright E2E tests, and production build PASS. Visually inspect `.cache/` screenshot of the Settings dialog on desktop and mobile.

- [ ] **Step 5: Commit Task 3**

```bash
git add src/Cards.jsx src/App.jsx src/styles.css tests/app.spec.js README.md docs/superpowers/specs/2026-12-23-mix-settings-design.md docs/superpowers/plans/2026-12-23-mix-settings.md
git commit -m "feat: add JLPT and kanji length mix settings UI with E2E tests"
```
