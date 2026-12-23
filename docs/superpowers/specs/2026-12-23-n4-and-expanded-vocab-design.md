# JLPT N4 Expansion & Common Vocabulary Pool Design

## Intent & Why
Expand Kanji Day beyond N3–N1 so Thai learners can study **JLPT N4** kanji and 漢語/compound vocabulary alongside a comprehensive pool of real-world **N4, N3, and N2** common vocabulary from KanjiAPI / JMdict — all pre-translated into natural Thai offline with zero API key setup required. At the same time, update the daily 100-word randomization settings and toolbar filter to include N4 with a new default JLPT split of **N4 15 / N3 30 / N2 35 / N1 20** while keeping word length at **1 / 2 / 3 kanji (25 / 50 / 25)**.

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Include all **166 JLPT N4 kanji** (`jlpt: 4`) from `kanjiapi_full.zip` in `src/data/kanji.json`, each with a short Thai gloss in `src/data/thai.json` for compound breakdown (`card.parts`).
  - Expand `scripts/vocabulary.tsv` (and compiled `src/data/words.json`) to include:
    - All existing 2,800 words (preserving all 1,396 N1 words as-is).
    - All JMdict priority-tagged (common) 1–3 kanji words whose constituent kanji are in `{N4, N3, N2, N1}` and whose hardest kanji is **N4, N3, or N2**.
    - ~50 curated common pure-N4 3-kanji words from JMdict (beyond the 59 priority-tagged ones) so the `(N4, 3-kanji)` cell has `>= 105` words.
  - Pre-translate every new word (~5,770 words) and all 166 N4 single kanji into natural, concise Thai without using `GEMINI_API_KEY`.
  - Consolidate all Thai translations into `scripts/vocabulary.tsv` -> `src/data/words.json` as the single source of truth (merging existing polished `gemini.json` glosses into `vocabulary.tsv` and clearing `src/data/gemini.json` to `{}` so the bundle does not ship duplicate translations).
  - Support 4 JLPT levels (`N4 / N3 / N2 / N1`) in `src/study.js`, `src/notebook.js`, `src/Cards.jsx`, `src/App.jsx`, and `src/styles.css`, with default mix `{ levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }`.
  - Add an `N4` filter chip to the main toolbar and an amber/ochre `.lvl4` badge & dot style distinct from N3 (green), N2 (blue), and N1 (purple).
  - Upgrade existing `localStorage` notebooks smoothly without wiping user history or bookmarks.
- **Non-Goals:**
  - Adding 4-kanji words (lengths remain strictly 1, 2, 3 kanji).
  - Adding JLPT N5 kanji (`jlpt: 5`).
  - Expanding N1 beyond its existing 1,396 words.
  - Using `GEMINI_API_KEY` / external API calls for translating this dataset.
  - Changing the 100-word deck size, 10-word review cap, or adding per-kanji cherry-picking / on-off level toggles beyond the existing 0–100 mix controls.
- **Anti-Goals:**
  - Allowing any `(level, length)` cell to drop below 100 words and crash narrow mixes (e.g. `N4 = 100` & `3-kanji = 100`).
  - Shipping untranslated English glosses, broken Thai characters, or duplicated ~8,500-word JSON payloads across both `words.json` and `gemini.json`.
  - Breaking mobile layout (zero horizontal overflow must hold from `320px` to `1440px` even with 5 toolbar filter chips).
  - Losing existing user bookmarks or historical decks in `localStorage` on upgrade.

## Constraints
- **Verified KanjiAPI / JMdict counts (`kanjiapi_full.zip`):**
  - `jlpt: 4` has **166 kanji** (total characters in `kanji.json` becomes `1,966 + 166 = 2,132`).
  - Union of existing 2,800 words + priority-tagged common 1–3 kanji words (constituents in N1–N4, hardest in N4/N3/N2):
    - `N4`: 1-kanji `114`, 2-kanji `601`, 3-kanji `59` (+ ~50 curated common JMdict pure-N4 3-kanji words -> `>= 105`, total ~820).
    - `N3`: 1-kanji `200`, 2-kanji `2,869`, 3-kanji `441` (total `3,510`).
    - `N2`: 1-kanji `191`, 2-kanji `2,275`, 3-kanji `374` (total `2,840`).
    - `N1`: 1-kanji `349`, 2-kanji `661`, 3-kanji `386` (total `1,396`, unchanged).
    - Grand total: **~8,570 words** (~5,770 newly added words).
- **Hardest-kanji rule preserved:** Every word's `level` remains `Math.min(...[...kanji].map(k => levels.get(k)))` (where `4` = N4, `3` = N3, `2` = N2, `1` = N1). Thus an N4 word consists exclusively of N4 kanji; compounds mixing N4 with N3/N2/N1 take the harder level.
- **Thai translation quality & validation:** Every word's `thai` must contain Thai characters (`/[ก-ฮ]/`), be concise (1–32 chars matching the existing flashcard gloss style, no notes/romanization/formatting), and accurately translate the whole word matching its JMdict reading and primary sense (not literal character-by-character concatenation).
- **Existing tests & build:** `npm test`, `npm run test:ui` (Playwright across desktop and mobile `320px`–`1440px`), and `npm run build` must all pass.

## Approaches Considered
1. **Approach 1 — Pad N4 3-kanji to `>= 105` words + single-source translations in `vocabulary.tsv` (Selected):**
   - Keeps the `>= 100` words/cell invariant intact across all 12 `(level, length)` cells so the `4×3` sampler always satisfies any user mix (`0..100` summing to `100`) exactly without fallback heuristics or error states.
   - Consolidates all Thai translations into `scripts/vocabulary.tsv` -> `src/data/words.json` and clears `src/data/gemini.json` to `{}`, eliminating ~300 KB of duplicate JSON in the client bundle and making `npm run sync` self-contained.
   - Trade-off: adds ~50 non-priority-tagged (but genuinely everyday) pure-N4 3-kanji compounds (e.g. `不用品`, `不親切`, `不注意`, `力不足`, `手不足`), and requires parallel batch translation of ~5,770 words + 166 kanji during implementation.
2. **Approach 2 — Strictly priority-tagged JMdict words only (59 N4 3-kanji) + relaxed sampler fallback (Rejected):**
   - Strictly adheres to JMdict priority tags, leaving only 59 words in `(N4, 3-kanji)`.
   - Trade-off: requires complex spill-over logic in `allocateGrid`/`drawSet` plus UI warnings whenever the user's mix asks for >59 `(N4, 3-kanji)` words, breaking the exact-count guarantee of the mix settings.

## Architecture & Design

### 1. Data Sync & Vocabulary Expansion (`scripts/sync.mjs`, `scripts/vocabulary.tsv`, `src/data/*.json`)
- Update `scripts/sync.mjs`:
  - Filter `kanjis` by `[1, 2, 3, 4].includes(k.jlpt)` instead of `[1, 2, 3]`.
  - Log counts for `[1, 2, 3, 4]`.
  - Keep strict validation: every `vocabulary.tsv` word must be 1–3 Han characters, every constituent character must exist in `kanji.json`, reading must match a JMdict variant (using `preferred` reading column when disambiguation is needed), `level = Math.min(...)`, and `thai` must be non-empty.
- Expand `src/data/thai.json`:
  - Add short, accurate Thai meanings for all **166 N4 kanji** (`jlpt: 4`), keeping all existing 1,966 entries intact.
- Expand `scripts/vocabulary.tsv`:
  - Merge existing polished `src/data/gemini.json` translations into the existing 2,800 rows of `scripts/vocabulary.tsv` (preserving any curated overrides where `vocabulary.tsv` already matches `tests/data.test.js`, e.g. `弁護士 -> ทนายความ`, and verifying no regression against existing assertions).
  - Extract all priority-tagged (`v.priorities.length > 0`) 1–3 kanji JMdict words whose constituents are all in N1–N4 and whose `Math.min` level is `4`, `3`, or `2`, excluding words already in `vocabulary.tsv`.
  - Extract ~50 high-utility non-priority pure-N4 3-kanji words from JMdict (prioritizing transparent everyday compounds, avoiding archaic/slang/abbreviations) so `(N4, 3-kanji)` reaches `>= 105` words.
  - Translate all ~5,770 new words into concise, natural Thai matching each word's best JMdict reading and English glosses, verify formatting (`/[ก-ฮ]/`, clean length, no English leakage or broken TSV tabs), and write them into `scripts/vocabulary.tsv`.
  - Run `npm run sync` to regenerate `src/data/kanji.json` and `src/data/words.json`.
  - Reset `src/data/gemini.json` to `{}` so the client uses `words.json` directly without duplicating ~8,570 strings (while keeping `npm run translate` and `tests/gemini.test.js` working intact if a user ever adds `GEMINI_API_KEY` later).

### 2. Sampling Engine & Storage Migration (`src/study.js`, `src/notebook.js`)
- Update `src/study.js`:
  - `LEVELS = [4, 3, 2, 1]`
  - `DEFAULT_MIX = { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }`
  - `isValidMix(mix)`: validates all 4 level keys (`4, 3, 2, 1`) are non-negative integers summing to `100`, and `lengths` is a 3-element array of non-negative integers summing to `100`.
  - `normalizeMix(mix)`: falls back to `DEFAULT_MIX` whenever `isValidMix(mix)` is false — which automatically upgrades legacy 3-level `prefs.mix` objects (missing key `4`) in existing `localStorage` notebooks to `{ levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }` without touching `days` or `bookmarks`.
  - Generalize `allocateGrid` and `drawSet` from hardcoded `3` level rows to `LEVELS.length` (`4×3` grid: 4 levels × 3 lengths). Review sampling (up to 10 from previous deck, proportional to `grid[i][j]`) and 4-tier cell fresh fallback remain identical in logic.
- `src/notebook.js`:
  - Existing `normalizeBook` and `readStored` already call `normalizeMix(prefs.mix)` and check `!isValidMix(saved?.prefs?.mix)` to persist the upgraded mix cleanly. Verify no hardcoded 3-level assumptions remain.

### 3. UI & Styling (`src/App.jsx`, `src/Cards.jsx`, `src/styles.css`)
- **Toolbar (`src/App.jsx`):**
  - Update filter buttons array from `[0, 3, 2, 1]` to `[0, 4, 3, 2, 1]` so toolbar shows: `ทั้งหมด 100`, `N4`, `N3`, `N2`, `N1`.
- **Settings Modal (`src/Cards.jsx`):**
  - Update `cloneMix`, `sameMix`, `levelStatus`, and `MixGroup` rows to cover `[4, 3, 2, 1]`.
  - Update the dynamic info note inside `SettingsDialog`:
    - `ชุดละ 100 คำ · N4 {active.levels[4]} / N3 {active.levels[3]} / N2 {active.levels[2]} / N1 {active.levels[1]}`
    - Update translation status line: when `translatedCount > 0` show Gemini count as before; otherwise show `คำแปลไทยพร้อมใช้งานครบ {vocabularyCount.toLocaleString('th-TH')} คำ` so learners see the full expanded pool count clearly.
- **Styles (`src/styles.css`):**
  - Add `.lvl4 { --tint: #fff3d6; --text: #9a5b00; --dot: #f5a623 }` (warm amber/ochre with WCAG AA contrast on `--tint`, matching the banner's golden rays `#ffb429` and visually distinct from N3 green, N2 blue, N1 purple).
  - Adjust `.filters` and `.filter` responsive rules at narrow viewports (`<= 620px` and `<= 365px`, e.g., allowing clean compact sizing or flex wrap) so all 5 filter buttons fit within `320px` width with zero horizontal overflow (`document.documentElement.scrollWidth === width`).

### 4. Tests & Documentation (`tests/*.test.js`, `tests/app.spec.js`, `README.md`)
- `tests/data.test.js`:
  - Update level set assertion to `[1, 2, 3, 4]` and character count expectation (`> 2100`); verify N4 kanji & words are present (while N5 `'一'` remains excluded) and every single character in `kanji.json` has a Thai gloss in `thai.json`.
  - Verify every `(level, length)` cell in `words.json` has `>= 100` words.
- `tests/study.test.js`:
  - Update `countLevels` to `[4, 3, 2, 1]`, `DEFAULT_MIX` to `{ levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }`, invalid mix cases (including legacy 3-level mix without key `4` falling back to `DEFAULT_MIX`), narrow single-cell test (including `N4 = 100` & `3-kanji = 100` across 20 consecutive draws!), and cycle-exhaustion tests adjusted cleanly for the ~8,570-word pool.
- `tests/app.spec.js`:
  - Update default assertions to `[15, 30, 35, 20]`, add `N4` filter click test, test legacy 3-level `prefs.mix` migration in `localStorage`, test `N4` stepper/input in Settings modal, and verify responsive zero-overflow across `320, 390, 455, 768, 1024, 1280, 1440` viewports.
- `README.md`:
  - Update pool counts table, default JLPT ratio (`N4 15 / N3 30 / N2 35 / N1 20`), and KanjiAPI sources (`N4`, `N3`, `N2`, `N1`).

## Left to the Builder
- Exact selection criteria and list of the ~50 common pure-N4 3-kanji padding words from JMdict (must be genuine, non-archaic words with valid readings).
- Exact parallel batching workflow/tooling used to translate the ~5,770 new words and 166 N4 kanji and run automated QA checks on the resulting TSV/JSON.
- Exact `preferred.json` entries for any N4 single kanji whose default reading from KanjiAPI would otherwise pick an uncommon/archaic reading.
- Exact CSS padding/gap/wrap adjustments for the 5 toolbar filter chips at `<= 620px` and `<= 365px` so they look balanced and pass all Playwright viewport checks.
- Exact cycle-boundary test structure in `tests/study.test.js` (e.g., testing full-pool exhaustion on a representative smaller pool or enough draws to stay fast while proving per-cell cycle reset).
