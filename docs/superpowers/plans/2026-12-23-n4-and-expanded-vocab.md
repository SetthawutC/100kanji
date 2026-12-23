# JLPT N4 Expansion & Common Vocabulary Pool Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add JLPT N4 kanji (166 characters) and expand the Kanji Day vocabulary pool to all common (priority-tagged) N4, N3, and N2 1–3 kanji words plus ~50 everyday pure-N4 3-kanji words (~8,570 total), all pre-translated into concise natural Thai offline, and upgrade the 100-word sampler, toolbar filter, and Settings UI to 4 JLPT levels (`N4 15 / N3 30 / N2 35 / N1 20`, lengths `25 / 50 / 25`).

**Architecture:** Extend `scripts/sync.mjs` to ingest JLPT levels `[1, 2, 3, 4]` from `kanjiapi_full.zip`, populate `src/data/thai.json` for all 166 N4 characters, and consolidate all ~8,570 Thai word translations into `scripts/vocabulary.tsv` -> `src/data/words.json` (resetting `src/data/gemini.json` to `{}`). Generalize `src/study.js` from a 3×3 grid to a 4×3 grid with automatic legacy 3-level `localStorage` migration, then expose `N4` in the toolbar filter (`src/App.jsx`), Settings mix dialog (`src/Cards.jsx`), warm amber `.lvl4` styling (`src/styles.css`), documentation (`README.md`), and Playwright E2E tests (`tests/app.spec.js`).

**Tech Stack:** React 19, Vite 8, Tailwind CSS 4, Node.js `node:test`, `fflate`, `wanakana`, Playwright (Chromium).

**Spec:** `docs/superpowers/specs/2026-12-23-n4-and-expanded-vocab-design.md`

## Global Constraints
- Every drawn set MUST contain exactly 100 distinct words across lengths 1, 2, and 3 kanji (NO 4-kanji words).
- Default mix MUST be `levels: { 4: 15, 3: 30, 2: 35, 1: 20 }` and `lengths: [25, 50, 25]`.
- Every `(level, length)` cell in `src/data/words.json` (4 levels × 3 lengths = 12 cells) MUST contain at least 100 words.
- Every word's `level` MUST equal `Math.min(...[...kanji].map(k => levels.get(k)))` (N4=4, N3=3, N2=2, N1=1); N5 kanji (`jlpt: 5`, e.g. `'一'`) MUST remain excluded.
- N1 vocabulary MUST stay at its existing 1,396 words; N4, N3, and N2 MUST include all existing words plus all JMdict priority-tagged 1–3 kanji words (with constituents in N1–N4), plus ~50 curated common pure-N4 3-kanji words.
- All translations MUST be generated offline with zero `GEMINI_API_KEY` usage, stored in `scripts/vocabulary.tsv` -> `src/data/words.json` (1–32 chars, `/[ก-ฮ]/`, natural whole-word Thai), with `src/data/gemini.json` set to `{}`.
- Existing `localStorage` notebooks (bookmarks, history decks, and legacy 3-level `prefs.mix`) MUST migrate cleanly without data loss.
- Zero horizontal overflow (`document.documentElement.scrollWidth === width`) on all viewports from `320px` to `1440px`.

## Review Focus
1. Legacy `localStorage` notebook with 3-level `prefs.mix` (`{ levels: { 3: 35, 2: 35, 1: 30 }, lengths: [25, 50, 25] }`, missing key `4`) -> MUST upgrade to `{ levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }` without altering today's existing cards or bookmarks (pinned in Task 3 & Task 4).
2. Extreme narrow N4 3-kanji mix (`N4=100` & `3-kanji=100`, smallest cell ~105–110 words) drawn 20 times consecutively -> MUST never throw and always yield 100 unique N4 3-kanji words with 10 reviews after draw 1 (pinned in Task 2 & Task 3).
3. Untranslated English glosses, invalid/overlong Thai text, duplicate words, or missing single-kanji `thai.json` entries across ~8,570 words & 2,132 kanji -> MUST be caught by automated assertions (pinned in Task 1 & Task 2).
4. Adding a 5th filter chip (`N4`) to `.filters` on narrow mobile screens (`320px`, `390px`) -> MUST fit cleanly with zero horizontal overflow (pinned in Task 4).
5. Clearing `src/data/gemini.json` to `{}` -> app MUST render full Thai translations from `words.json`, show built-in translated count in `SettingsDialog`, and keep `tests/gemini.test.js` passing (pinned in Task 2 & Task 4).

---

### Task 1: Expand KanjiAPI Sync to JLPT N4 & Add 166 N4 Kanji Glosses

**Files:**
- Modify: `scripts/sync.mjs:16-20,66`
- Modify: `src/data/thai.json`
- Modify: `src/data/preferred.json` (only if any N4 single kanji needs a common reading override)
- Regenerate: `src/data/kanji.json`
- Test: `tests/data.test.js`

**Interfaces:**
- Consumes: `https://kanjiapi.dev/kanjiapi_full.zip` (cached locally in gitignored `.cache/kanjiapi_full.zip`)
- Produces:
  - `src/data/kanji.json`: 2,132 entries covering `level` in `[1, 2, 3, 4]` (including all 166 `level: 4` kanji)
  - `src/data/thai.json`: short Thai gloss for every character in `src/data/kanji.json`
  - `scripts/sync.mjs`: accepts `[1, 2, 3, 4]` kanji levels and logs `N1`..`N4` counts

- [ ] **Step 1: Update `tests/data.test.js` with failing N4 character assertions**

Update the kanji dataset test in `tests/data.test.js`:
- Assert `cards.length > 2100` and `[...new Set(cards.map(c => c.level))].sort()` equals `[1, 2, 3, 4]`.
- Assert N4 characters exist (e.g., `cards.find(c => c.kanji === '会').level === 4`, `cards.find(c => c.kanji === '世').level === 4`) while N5 `'一'` remains absent (`!cards.some(c => c.kanji === '一')`).
- In the `thai.json` test, keep iterating all characters in `kanji.json` and assert `thai['会']` and `thai['世']` match `/[ก-ฮ]/`.

- [ ] **Step 2: Run data test to verify failure**

Run: `node --test tests/data.test.js`
Expected: FAIL (`kanji.json` has only `[1, 2, 3]` and `< 2100` characters).

- [ ] **Step 3: Cache `kanjiapi_full.zip`, update `scripts/sync.mjs`, and add all 166 N4 kanji glosses to `src/data/thai.json`**

- Download `https://kanjiapi.dev/kanjiapi_full.zip` into `.cache/kanjiapi_full.zip` (gitignored) so subsequent sync runs are offline and instant.
- Update `scripts/sync.mjs`:
  - Line 17: change `[1, 2, 3].includes(k.jlpt)` to `[1, 2, 3, 4].includes(k.jlpt)`.
  - Line 66: change `for (const level of [1,2,3])` to `for (const level of [1,2,3,4])`.
- Inspect all 166 `jlpt === 4` kanji from `.cache/kanjiapi_full.zip` (their kanji, meanings, kun/on readings).
- Add accurate, concise Thai glosses for all 166 N4 kanji into `src/data/thai.json` (preserving all 1,966 existing keys).
- Check `makeEntry` default readings for the 166 N4 kanji; add any needed overrides to `src/data/preferred.json` if a character would otherwise pick an archaic/uncommon reading.
- Run `npm run sync -- .cache/kanjiapi_full.zip` to regenerate `src/data/kanji.json` (keeping `words.json` valid with existing 2,800 words).

- [ ] **Step 4: Run unit tests to verify Task 1 passes**

Run: `npm test`
Expected: PASS (`tests/data.test.js`, `tests/study.test.js`, `tests/gemini.test.js` all green; `kanji.json` has 2,132 characters across N1–N4).

- [ ] **Step 5: Commit Task 1**

```bash
git add scripts/sync.mjs src/data/kanji.json src/data/thai.json src/data/preferred.json tests/data.test.js
git commit -m "feat: include JLPT N4 kanji and Thai character glosses in sync"
```

---

### Task 2: Expand & Translate Common N4 / N3 / N2 Vocabulary Pool

**Files:**
- Modify: `scripts/vocabulary.tsv`
- Regenerate: `src/data/words.json`
- Modify: `src/data/gemini.json` (reset to `{}`)
- Test: `tests/data.test.js`

**Interfaces:**
- Consumes: `.cache/kanjiapi_full.zip`, updated `scripts/sync.mjs` and `src/data/kanji.json` from Task 1, existing `src/data/gemini.json` and `scripts/vocabulary.tsv`
- Produces:
  - `scripts/vocabulary.tsv`: ~8,570 verified TSV rows (`kanji\tpreferred\tthai`) covering all existing 2,800 words (merged with best existing `gemini.json` glosses) + all JMdict priority-tagged 1–3 kanji N4/N3/N2 words + ~50 curated everyday pure-N4 3-kanji words
  - `src/data/words.json`: ~8,570 compiled entries with `>= 100` words in every `(level, length)` cell for `level` in `[4, 3, 2, 1]` and `length` in `[1, 2, 3]`
  - `src/data/gemini.json`: `{}`

- [ ] **Step 1: Add failing vocabulary-pool & cell-size assertions in `tests/data.test.js`**

Add assertions to `tests/data.test.js`:
- Every `(level, length)` cell for `level` in `[4, 3, 2, 1]` and `length` in `[1, 2, 3]` has `>= 100` words in `words.json`.
- Total `words.json` count `>= 8500`.
- Every `word.thai` matches `/^[ก-๛ ()ๆ\-\/.,・]+$/` (or strict Thai flashcard format with `/[ก-ฮ]/`, length `<= 32`, no Latin letters `[A-Za-z]`, no tabs).
- Spot-check N4 words exist with expected level `4` and Thai gloss (e.g., `世界`, `勉強`, `不安`, `不用品` or chosen everyday N4 3-kanji words) alongside existing checks (`眼鏡`, `冷蔵庫`, `弁護士`, `米`).

- [ ] **Step 2: Run data test to verify failure**

Run: `node --test tests/data.test.js`
Expected: FAIL (`N4` cells have 0 words; total words = 2,800 < 8,500).

- [ ] **Step 3: Extract candidate words, merge existing `gemini.json` glosses, and translate all ~5,770 new words offline**

- Write a temporary scratch script (in `<appDataDir>/brain/.../scratch/` — never committed to repo) to:
  1. Merge existing `src/data/gemini.json` glosses into existing 2,800 `scripts/vocabulary.tsv` rows (keeping `弁護士 -> ทนายความ` and any existing test-pinned glosses intact).
  2. Extract all JMdict priority-tagged (`v.priorities.length > 0`) 1–3 kanji words from `.cache/kanjiapi_full.zip` whose constituents are all in `kanji.json` (`N1..N4`), whose `Math.min` level is `4`, `3`, or `2`, and that are not already in `vocabulary.tsv` (~5,720 words), recording each word's best JMdict reading (`kana`) and English glosses (`meanings`).
  3. Extract all remaining non-priority pure-N4 3-kanji JMdict candidates (~336 candidates), inspect them, and select ~50–55 genuinely common, transparent, everyday words (such as `不用品`, `不親切`, `不注意`, `力不足`, `手不足`, `不同意`, `不勉強`, `不用心`, `不安心`, `不動心`, etc. — avoiding archaic/slang/abbreviations) so `(N4, 3-kanji)` reaches `>= 105` words.
- Translate all ~5,770 new words into concise, natural whole-word Thai flashcard glosses (1–26 chars target, max 32 chars, matching each word's JMdict reading and primary sense, no English/romaji/notes) using parallel batch workers (`run_workflow` / parallel subagents), validating every batch automatically for completeness, no duplicates, no Latin chars, Thai presence `/[ก-ฮ]/`, and length `<= 32`.
- Re-translate any failed/missing items until 100% of the ~5,770 new words pass validation.
- Write the full merged & sorted TSV into `scripts/vocabulary.tsv`, reset `src/data/gemini.json` to `{}`, and run `npm run sync -- .cache/kanjiapi_full.zip` to regenerate `src/data/words.json`.

- [ ] **Step 4: Run data and Gemini unit tests to verify Task 2 passes**

Run: `node --test tests/data.test.js tests/gemini.test.js`
Expected: PASS (all ~8,570 words verified against KanjiAPI, every 4×3 cell `>= 100` words, zero English/broken translations, `gemini.test.js` green).

- [ ] **Step 5: Commit Task 2**

```bash
git add scripts/vocabulary.tsv src/data/words.json src/data/gemini.json tests/data.test.js
git commit -m "feat: add common N4/N3/N2 vocabulary pool with built-in Thai translations"
```

---

### Task 3: Upgrade Sampling Engine to 4×3 Grid & Legacy Mix Migration

**Files:**
- Modify: `src/study.js:4-208`
- Check/Verify: `src/notebook.js`
- Test: `tests/study.test.js`

**Interfaces:**
- Consumes: `src/data/words.json` word shape `{ kanji: string, level: 1 | 2 | 3 | 4 }` from Task 2
- Produces:
  - `export const DEFAULT_MIX = { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }`
  - `export const DAILY_MIX = DEFAULT_MIX.lengths`
  - `export function isValidMix(mix): boolean` (requires integer keys `4, 3, 2, 1` summing to `100` and 3-element `lengths` summing to `100`)
  - `export function normalizeMix(mix): { levels: { 4: number, 3: number, 2: number, 1: number }, lengths: [number, number, number] }`
  - `export function withDay(state, day, pool, mix = DEFAULT_MIX)`
  - `export function newSet(state, day, pool, action, mix = DEFAULT_MIX)`

- [ ] **Step 1: Update and add failing unit tests in `tests/study.test.js`**

Update `tests/study.test.js`:
- Update `countLevels` to `[4, 3, 2, 1]`.
- Update default assertions to `DEFAULT_MIX = { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }` and default drawn level counts `[15, 30, 35, 20]`.
- In `isValidMix` / `normalizeMix` test:
  - Add legacy 3-level object `{ levels: { 3: 35, 2: 35, 1: 30 }, lengths: [25, 50, 25] }` to `invalidCases` and assert `normalizeMix` returns `DEFAULT_MIX` (with `4: 15, 3: 30, 2: 35, 1: 20`).
  - Update valid custom mix to 4 levels (e.g. `{ levels: { 4: 20, 3: 40, 2: 30, 1: 10 }, lengths: [40, 40, 20] }`).
- Add extreme narrow N4 3-kanji test: `{ levels: { 4: 100, 3: 0, 2: 0, 1: 0 }, lengths: [0, 0, 100] }` across 20 consecutive draws — always 100 unique N4 3-kanji words, 10 reviews after draw 1, never throws.
- Update disjoint mix switch test to switch `N1=100` -> `N4=100` -> `N4=100` (0 reviews on transition, 10 reviews on next draw).
- For the two cycle-boundary tests (`many manual draws` and `100 distinct words ... across cycle boundaries`): keep 100 draws on the real ~8,570-word `pool` checking exact `[15, 30, 35, 20]` / `[25, 50, 25]` and 10 non-repeating reviews every draw, and verify full-pool exhaustion (`all.size === smallPool.length`) on a representative 4×3 subset pool (e.g. 120 words per cell = 1,440 words across 40 draws) so tests remain fast while strictly proving per-cell cycle reset.

- [ ] **Step 2: Run study unit tests to verify failure**

Run: `node --test tests/study.test.js`
Expected: FAIL (`DEFAULT_MIX` still has 3 levels `{3: 35, 2: 35, 1: 30}`).

- [ ] **Step 3: Implement 4×3 grid and 4-level validation in `src/study.js`**

- Set `export const DEFAULT_MIX = { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }`.
- Set `const LEVELS = [4, 3, 2, 1]`.
- Update `normalizeMix` to copy `4, 3, 2, 1` keys cleanly.
- Generalize `allocateGrid` and `drawSet` loop bounds and array constructors from hardcoded `3` level rows to `LEVELS.length` (`4` rows × `3` length columns).
- Inspect `src/notebook.js` to confirm `normalizeBook`, `readStored`, `saveMix`, and `withDay` work identically with the 4-level `mix` shape (no edits needed unless a 3-level assumption exists).

- [ ] **Step 4: Run full unit test suite to verify Task 3 passes**

Run: `npm test`
Expected: PASS (`tests/data.test.js`, `tests/study.test.js`, `tests/gemini.test.js` all green).

- [ ] **Step 5: Commit Task 3**

```bash
git add src/study.js tests/study.test.js
git commit -m "feat: upgrade 2D mix sampling and migration to 4 JLPT levels (N4-N1)"
```

---

### Task 4: Add N4 Filter, 4-Level Settings UI, Styling, Docs & Playwright E2E Verification

**Files:**
- Modify: `src/App.jsx:60-65`
- Modify: `src/Cards.jsx:49-56,95,133-167`
- Modify: `src/styles.css:79-90,256-261,296-301`
- Modify: `README.md`
- Modify: `tests/app.spec.js`

**Interfaces:**
- Consumes: `DEFAULT_MIX`, `isValidMix` from `./study.js`; `vocabularyCount`, `translatedCount` from `./notebook.js`
- Produces:
  - Toolbar filter buttons `[0, 4, 3, 2, 1]` (`ทั้งหมด`, `N4`, `N3`, `N2`, `N1`)
  - `.lvl4` CSS token set (`--tint: #fff3d6; --text: #9a5b00; --dot: #f5a623`)
  - Updated `SettingsDialog` with 4 JLPT rows (`N4`, `N3`, `N2`, `N1`), dynamic 4-level `.note` summary, and built-in translation count copy (`คำแปลไทยพร้อมใช้งานครบ X คำ`)

- [ ] **Step 1: Update Playwright E2E tests in `tests/app.spec.js` for N4 filter, 4-level mix defaults, legacy migration, and mobile fit**

Update `tests/app.spec.js`:
- In `browse and save`:
  - Assert default JLPT distribution `[4, 3, 2, 1]` equals `[15, 30, 35, 20]` and lengths `[1, 2, 3]` equal `[25, 50, 25]`.
  - Simulate legacy `localStorage` notebook with 3-level `prefs.mix = { levels: { 3: 35, 2: 35, 1: 30 }, lengths: [25, 50, 25] }` (and `day.learned`): after reload, assert today's glyphs did NOT change, `hasLearned` is `false`, and `prefs.mix` migrated to `{ levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }`.
  - Test clicking `N4` filter button (`page.getByRole('button', { name: 'N4', exact: true })`): assert cards show `N4` badge and count equals `15`.
- In `customize JLPT and length mix in settings`:
  - Update `mixCounts` to `[4, 3, 2, 1]`.
  - Verify defaults: `จำนวนคำ N4` = `'15'`, `N3` = `'30'`, `N2` = `'35'`, `N1` = `'20'`, lengths `'25'`, `'50'`, `'25'`, `.note` shows `N4 15 / N3 30 / N2 35 / N1 20` and `คำแปลไทยพร้อมใช้งานครบ`.
  - Verify clearing `N4` (`""`) shows `ขาดอีก 15` without `NaN` and disables both save buttons; overflowing total disables both save buttons.
  - Test custom 4-level mix (e.g., `N4=25, N3=35, N2=40, N1=0`, lengths `30/50/20`) with `บันทึกไว้ใช้ครั้งถัดไป` -> `ชุดถัดไป`.
  - Test `ค่าเริ่มต้น` restores `15/30/35/20` and `25/50/25`.
  - Test `N4=100, N3=0, N2=0, N1=0` with `lengths=20/60/20` and `บันทึกและสุ่มชุดใหม่` -> immediate 100 N4 cards, reload persistence, and archive check in `ประวัติ`.
- Keep all viewport overflow assertions (`320, 390, 455, 768, 1024, 1280` and settings modal at `320`, `390`).

- [ ] **Step 2: Run Playwright UI tests to verify failure**

Run: `npm run test:ui`
Expected: FAIL (`N4` filter button and `จำนวนคำ N4` input do not exist yet).

- [ ] **Step 3: Implement UI updates in `src/App.jsx`, `src/Cards.jsx`, `src/styles.css`, and update `README.md`**

- `src/App.jsx`: change `[0,3,2,1]` in `Toolbar` to `[0,4,3,2,1]`.
- `src/Cards.jsx`:
  - Update `cloneMix`, `sameMix`, `levelStatus`, and `MixGroup` JLPT rows to `[4, 3, 2, 1]`.
  - Update `.note` in `SettingsDialog`:
    - Line 1: `ชุดละ 100 คำ · N4 {active.levels[4]} / N3 {active.levels[3]} / N2 {active.levels[2]} / N1 {active.levels[1]}`
    - Translation line: `{translatedCount ? 'คำแปลจาก Gemini '+translatedCount.toLocaleString('th-TH')+' / '+vocabularyCount.toLocaleString('th-TH')+' คำ' : 'คำแปลไทยพร้อมใช้งานครบ '+vocabularyCount.toLocaleString('th-TH')+' คำ'}`
- `src/styles.css`:
  - Add `.lvl4 {--tint:#fff3d6;--text:#9a5b00;--dot:#f5a623}` beside `.lvl3/.lvl2/.lvl1`.
  - Update `.filters` / `.filter` responsive rules at `<= 620px` and `<= 365px` (e.g., `flex-wrap: wrap` or tighter horizontal padding/gap) so all 5 chips (`ทั้งหมด 100`, `N4`, `N3`, `N2`, `N1`) stay cleanly within `320px` and `390px` with zero horizontal scroll.
- `README.md`:
  - Update vocabulary pool counts table (exact 1/2/3-kanji totals), default JLPT ratio (`N4 15 / N3 30 / N2 35 / N1 20`), and KanjiAPI sources (`N4`, `N3`, `N2`, `N1`).

- [ ] **Step 4: Run full verification suite and inspect screenshots**

Run:
- `npm test`
- `npm run test:ui`
- `npm run build`
Expected: All unit tests, all Playwright E2E tests, and production Vite build PASS with zero errors. Visually inspect `.cache/desktop.png`, `.cache/mobile.png`, `.cache/size-320.png`, `.cache/settings-desktop.png`, and `.cache/settings-mobile.png` via `read_file` to verify layout, N4 badge contrast, and 5-button toolbar fit.

- [ ] **Step 5: Commit Task 4**

```bash
git add src/App.jsx src/Cards.jsx src/styles.css README.md tests/app.spec.js docs/superpowers/specs/2026-12-23-n4-and-expanded-vocab-design.md docs/superpowers/plans/2026-12-23-n4-and-expanded-vocab.md
git commit -m "feat: add N4 filter, 4-level mix UI, amber badge styling, and E2E tests"
```
