# AnchorI Vocabulary Migration, Real JLPT Word Levels & Full Thai Retranslation Design

## Intent & Why
Replace Kanji Day's hardest-kanji-level heuristic and error-prone Thai translations with a clean, authentic **JLPT N4–N1** vocabulary dataset sourced from [`AnchorI/jlpt-kanji-dictionary`](https://github.com/AnchorI/jlpt-kanji-dictionary) (MIT), mapped strictly to **real JLPT vocabulary levels** (`Bluskyo/JLPT_Vocabulary`, MIT — excluding N5 and non-JLPT words), and **100% freshly translated into accurate, natural Thai** across all 4,124 words and all 2,136 Joyo constituent kanji using full multi-sense dictionary context rather than only JMdict's first gloss.

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Switch the primary kanji and vocabulary dataset to `AnchorI/jlpt-kanji-dictionary` (`jlpt-kanji.json` for all 2,136 Joyo kanji N5–N1 + `dictionary_part_1..4.json` for 1–3 kanji vocabulary), supplementing single-kanji `on`/`kun` readings, stroke counts, and JMdict full multi-sense glosses/priority tags from `kanjiapi_full.zip`.
  - Assign **real JLPT vocabulary levels (`N4`, `N3`, `N2`, `N1`)** using the MIT-licensed [`Bluskyo/JLPT_Vocabulary`](https://github.com/Bluskyo/JLPT_Vocabulary) dataset (cleaned Tanos/Waller 5-level JLPT word list):
    - **Exclude N5 words** (`Math.max(levels) === 5` in JLPT vocabulary).
    - **Exclude non-JLPT words** (no obscure/non-JLPT filler words such as `副官`, `公使`, `死力`, `不発`).
    - **Keep strictly all N4, N3, N2, N1** pure 1–3 kanji words present in `AnchorI/jlpt-kanji-dictionary` whose constituent kanji are in the 2,136 Joyo kanji (**`4,124` words total**: `N4` 284, `N3` 1,074, `N2` 895, `N1` 1,871).
  - **Re-translate 100% of all 4,124 words** in `scripts/vocabulary.tsv` and verify/complete all **2,136 Joyo kanji** breakdown glosses in `src/data/thai.json` (adding the newly included N5 + Joyo kanji glosses) into concise, accurate, everyday Thai using **all JMdict senses** + AnchorI's `glossary_en` / `glossary_ru` (fixing first-sense traps like `運転` → `การขับรถ / การเดินเครื่อง`, `和` → `ความสงบ / แบบญี่ปุ่น`, `商` → `การค้า`).
  - Keep `scripts/vocabulary.tsv` → `src/data/words.json` as the offline single source of truth (keeping `src/data/gemini.json` as `{}`). **Disable automatic `prepareTranslations(env)` hooks in `vite.config.js`** so `npm run dev` and `npm run build` never overwrite vetted Thai translations or burn a user's `GEMINI_API_KEY` from `.env`; keep `npm run translate` working as an explicit opt-in CLI tool.
  - Support **explicit per-word `level`** in `scripts/vocabulary.tsv` (4-column TSV: `kanji\tpreferred\tlevel\tthai`) so `scripts/sync.mjs` uses each word's verified JLPT level instead of `Math.min(...kanjiLevels)`.
  - Add **graceful cell spillover** in `src/study.js` so `drawSet` never crashes when a narrow user mix (e.g., `N4 = 100` & `3-kanji = 100`, `N3 = 100` & `3-kanji = 100`, or `N2 = 100` & `1-kanji = 100`) asks for more cards than exist in a real JLPT cell (`N4` 3-kanji = 18, `N3` 3-kanji = 15, `N2` 1-kanji = 48, `N2` 3-kanji = 58, `N1` 3-kanji = 42), while preserving 10 reviews on Day 2+ and avoiding unbadged `yesterday` repeats, and keeping `DEFAULT_MIX` (`N4 15 / N3 30 / N2 35 / N1 20` × `25 / 50 / 25`) exact with zero spillover.
  - Add `.lvl5` badge styling in `src/styles.css` for N5 constituent kanji appearing inside `card.parts` breakdowns (e.g., `人 [N5]` inside N3 `人間`), and update tooltips/notes/footer/README/licenses to accurately describe real JLPT word levels and attribute `AnchorI/jlpt-kanji-dictionary` & `Bluskyo/JLPT_Vocabulary`.
- **Non-Goals:**
  - Adding an `N5` filter tab or 5th level in the daily mix UI (deck levels remain strictly 4 levels: `N4 / N3 / N2 / N1`).
  - Including non-JLPT words or padding small 3-kanji cells with non-JLPT words.
  - Adding 4+ kanji words or kana-mixed words (vocabulary remains strictly 1–3 Han characters).
  - Displaying Russian glosses or full example sentences on cards.
  - Calling `GEMINI_API_KEY` or adding runtime backend APIs.
- **Anti-Goals:**
  - Keeping the old `Math.min(...kanjiLevels)` word-level formula that labels `副官`/`公使`/`死力` as N2/N4 or `練習`/`歴史`/`環境` as N2/N1.
  - Translating from JMdict sense 0 (`meanings[0]`) alone or leaving untranslated English, broken Thai, or archaic primary meanings on everyday words.
  - Crashing when a user picks an extreme mix like `N3 = 100 & 3-kanji = 100` or `N1 = 100 & 3-kanji = 100`.
  - Breaking existing `localStorage` notebooks (old bookmarks/history referencing removed words continue rendering safely via `.filter(Boolean)`).

## Constraints
- **Verified dataset facts (`.cache/jlpt-kanji-dictionary`, `.cache/bluskyo-jlpt-vocab.json`, `.cache/kanjiapi_full.zip`):**
  - `AnchorI/jlpt-kanji.json`: 2,136 Joyo kanji (`N5`: 80, `N4`: 170, `N3`: 370, `N2`: 380, `N1`: 1,135, `null`: 1 `剥` → normalized to `level: 1`). All 2,136 exist in `kanjiapi_full.zip` for `on`/`kun` readings and stroke counts.
  - `AnchorI/dictionary_part_1..4.json`: 220,885 entries (68,003 unique pure 1–3 kanji words over Joyo kanji). Contains no `jlpt` field on words and keeps only JMdict sense 1 (`pos: "1 ..."`).
  - `Bluskyo/JLPT_Vocabulary` (`JLPT_vocab_ALL.json`, MIT): 8,138 entries, 4,688 unique 1–3 kanji words (`N5`–`N1`). For words appearing at multiple JLPT levels (e.g., `練習` listed at both N5 and N3), take the **easiest level (`Math.max`)** so N5 vocabulary is cleanly excluded from N4–N1.
  - Resulting verified 4×3 vocabulary grid (**4,124 total words**):
    - `N4`: 1-kanji `71`, 2-kanji `195`, 3-kanji `18` (**284** total)
    - `N3`: 1-kanji `255`, 2-kanji `804`, 3-kanji `15` (**1,074** total)
    - `N2`: 1-kanji `48`, 2-kanji `789`, 3-kanji `58` (**895** total)
    - `N1`: 1-kanji `199`, 2-kanji `1,630`, 3-kanji `42` (**1,871** total)
  - Note on `DEFAULT_MIX` (`N4 15 / N3 30 / N2 35 / N1 20` × `25 / 50 / 25`): max demand per cell is `N4_1: 4, N4_2: 8, N4_3: 4`, `N3_1: 8, N3_2: 15, N3_3: 8`, `N2_1: 9, N2_2: 18, N2_3: 9`, `N1_1: 5, N1_2: 10, N1_3: 5` — every single cell in `DEFAULT_MIX` has comfortable headroom (`>= 15` words, zero spillover under default mix!).
- **Thai translation rules:**
  - Concise flashcard gloss in natural Thai (1–38 chars, must match `/[ก-ฮ]/`, no English/romaji leakage, no numbering/parenthetical dictionary notes unless cleanly disambiguating units/terms).
  - Must reflect the **primary everyday Japanese meaning** across all JMdict senses + AnchorI English/Russian glosses, matching the selected reading (`kana`).
- **Verification:** `npm test`, `npm run test:ui` (Playwright desktop + mobile `320px`–`1440px`), and `npm run build` must all pass cleanly without invoking Gemini.

## Approaches Considered
1. **Approach 1 — Strict JLPT N4–N1 words only (`AnchorI/jlpt-kanji-dictionary` ∩ `Bluskyo/JLPT_Vocabulary`, 4,124 words) + full Thai re-translation + graceful spillover (Selected):**
   - Clean, balanced JLPT N4–N1 distribution (`N4` 284 / `N3` 1,074 / `N2` 895 / `N1` 1,871) with zero non-JLPT bloat, authoritative per-word JLPT levels, small fast client bundle, and 100% fresh multi-sense Thai translations.
   - Trade-off: requires graceful spillover in `src/study.js` when a user picks an extreme custom mix exceeding a real JLPT cell's size (e.g., `N3 = 100 & 3-kanji = 100`).
2. **Approach 2 — JLPT N4–N1 + 4,035 non-JLPT high-frequency AnchorI words routed into N1 (Rejected):**
   - Caused N1 to bloat to 5,906 words (72% of deck) and misclassified everyday words like `休日`, `大雪`, `手足` into N1.
3. **Approach 3 — JLPT N4–N1 + LLM-estimated JLPT levels for 4,035 non-JLPT AnchorI words (Rejected):**
   - User preferred sticking strictly to the verified 4,124-word JLPT list without adding non-JLPT words.

## Architecture & Design

### 1. Data Pipeline (`scripts/sync.mjs`, `scripts/vocabulary.tsv`, `src/data/*.json`)
- **`scripts/vocabulary.tsv` schema (4 columns, tab-separated):**
  - `kanji\tpreferred_kana\tlevel\tthai`
  - `level` is strictly `'1' | '2' | '3' | '4'` (explicit real JLPT word level from `Bluskyo/JLPT_Vocabulary`, NOT derived from constituent kanji).
- **`scripts/sync.mjs`:**
  - Reads `AnchorI/jlpt-kanji.json` (local `.cache/jlpt-kanji-dictionary` or GitHub raw URL) for the 2,136 Joyo kanji and their canonical JLPT kanji levels (`N5`–`N1`, mapping `剥` `null` → `1`), and `AnchorI/dictionary_part_1..4.json` to verify that every word in `vocabulary.tsv` exists in AnchorI.
  - Reads `kanjiapi_full.zip` (local `.cache/kanjiapi_full.zip` or download) to supply `on`, `kun`, `strokes`, and full multi-sense JMdict `meanings` (merging glosses across top senses, not just `meanings[0]`) + priority-ranked reading selection (preferring `preferred_kana`, then Bluskyo/AnchorI/JMdict priority reading).
  - Writes `src/data/kanji.json` (2,136 Joyo kanji with `kanji, level (1..5), on, kun, meanings, strokes`) and `src/data/words.json` (4,124 words with `kanji, level (1..4), kana, meanings, thai`).
  - Validates: 1–3 Han chars, every constituent char exists in `kanji.json`, `level` in `{1,2,3,4}`, `kana` matches a verified AnchorI/JMdict reading, `thai` is non-empty Thai, zero duplicates.
- **Full Retranslation & QA (`scripts/vocabulary.tsv`, `src/data/thai.json`, `src/data/preferred.json`):**
  - Re-translate all **4,124 words** in parallel batches using a dynamic workflow (`run_workflow`), providing each worker agent with: `kanji`, `kana`, `level`, ALL JMdict senses (`meanings`), and AnchorI `glossary_en` + `glossary_ru` (translating fresh from the Japanese word + full senses, never blindly copying old translations).
  - Complete and audit `src/data/thai.json` for all **2,136 Joyo kanji** (adding the ~251 newly included N5 + Joyo kanji and fixing any awkward existing single-character glosses).
  - Audit `preferred_kana` in `vocabulary.tsv` (informed by Bluskyo's JLPT reading + AnchorI reading + JMdict priority) and `src/data/preferred.json` for single-kanji cards so primary readings match everyday Japanese usage (e.g., `日本` → `にほん`, `和` → `わ`, `運転` → `うんてん`).
  - Run automated + LLM spot-check QA pass on the complete 4,124-word dataset before compiling `src/data/words.json` and keeping `src/data/gemini.json` as `{}`.

### 2. Graceful Cell Spillover in Sampling (`src/study.js`)
- Keep `LEVELS = [4, 3, 2, 1]`, `DEFAULT_MIX = { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }`, `isValidMix`, `normalizeMix`, and `allocateGrid` unchanged.
- In `drawSet`:
  - **Step 1 — Compute `effectiveGrid` before drawing reviews or fresh words:** for any `(i, j)` where `grid[i][j] > buckets[i][j].length` (only possible under extreme custom mixes like `N4 = 100 & 3-kanji = 100` where `buckets[0][2]` has 18 words, or `N3 = 100 & 3-kanji = 100` with 15 words), clamp `effectiveGrid[i][j] = buckets[i][j].length` and spill the excess deterministically into other lengths `j' != j` of the **same JLPT level `i`** (proportionally to remaining bucket capacity; falling back to adjacent levels only if an entire level had fewer words than requested, which never occurs since N4=284, N3=1,074, N2=895, N1=1,871 are all `>= 100`).
  - **Step 2 — Run review selection against `effectiveGrid`** (preserving 10 non-consecutive review words on Day 2+ even under extreme mixes, since spilled-to lengths in the same JLPT level now carry non-zero quota in `effectiveGrid`).
  - **Step 3 — Fill `fresh` quotas with spillover before unbadged `yesterday` repeats:** for each `(i, j)`, run tiers 1–3 (`!seen && !recent && !yesterday`, cell cycle reset `!yesterday && !recent`, and `!yesterday`). If a small bucket still falls short of `quota` without repeating unbadged `yesterday` words, spill the remaining slots into other lengths of the **same JLPT level `i`** (using the same `!yesterday` cascade) before falling back to Tier 4 (`!chosen.has(k)`).
  - Guarantee: every drawn deck always has **100 unique words**, exact JLPT level counts are ALWAYS preserved for any valid mix, `reviews.length === 10` on Day 2+ (for same/compatible mixes), zero unbadged `yesterday` repeats when same-level pool `>= 190` (all 4 levels have `>= 284`!), and `DEFAULT_MIX` has zero spillover (`effectiveGrid === grid`).

### 3. UI, Vite Config, Styling, Attribution & Tests (`vite.config.js`, `src/Cards.jsx`, `src/styles.css`, `src/App.jsx`, `tests/*`, `README.md`, `public/licenses.txt`)
- **`vite.config.js`**: remove the automatic `prepareTranslations(env)` calls from `command === 'build'` and `configureServer()` (keeping `npm run translate` and `scripts/translate.mjs` intact as explicit opt-in) so local `.env` credentials never overwrite `words.json` translations or incur surprise API usage.
- **`src/styles.css`**: add `.lvl5 { --tint: #e8f7f5; --text: #0f6b63; --dot: #14b8a6 }` (distinct teal with WCAG AA contrast) for N5 constituent kanji badges inside `card.parts` breakdowns.
- **`src/Cards.jsx`**:
  - Change `<Level>` tooltip from `"ระดับของคันจิที่ยากที่สุดในคำ"` to `"ระดับ JLPT"`.
  - Change settings info line from `"ระดับอิงจากคันจิที่ยากที่สุดในแต่ละคำ"` to `"ระดับคำศัพท์อิงตามมาตรฐาน JLPT N4–N1"`.
- **`src/App.jsx` & `public/licenses.txt` & `README.md`**:
  - Credit `AnchorI/jlpt-kanji-dictionary` (MIT), `Bluskyo/JLPT_Vocabulary` (MIT), and `KanjiAPI` / `EDRDG` (JMdict & KANJIDIC).
  - Update `README.md` word counts table (4,124 words), data-source explanation, and note that `npm run translate` is manual opt-in.
- **Tests (`tests/data.test.js`, `tests/study.test.js`, `tests/app.spec.js`)**:
  - `tests/data.test.js`: verify 2,136 Joyo kanji (`levels 1..5`), 4,124 words strictly `level in [1,2,3,4]`, N5 words excluded (e.g., `学校`, `会社`, `仕事` absent), non-JLPT words excluded (`副官`, `公使`, `死力` absent), N4–N1 real levels verified (`歴史` = N4, `運転` = N4, `環境` = N3, `配偶者` = N1), every constituent kanji in `words.json` has a Thai gloss in `thai.json`, every word has clean Thai and valid reading, and regression checks for fixed first-sense traps (`運転`, `和`, `商`, `配偶者`).
  - `tests/study.test.js`: verify `DEFAULT_MIX` has exact cell counts (0 spillover), and extreme mixes (`N4=100 & 3-kanji=100`, `N3=100 & 3-kanji=100`, `N2=100 & 1-kanji=100`, `N1=100 & 3-kanji=100`) always return 100 unique words with exact JLPT level totals, 10 reviews on Day 2+, and zero unbadged `yesterday` repeats across 20 consecutive draws.
  - `tests/app.spec.js`: verify all 8 E2E scenarios pass across desktop & mobile viewports (`320px`–`1440px`), including `.lvl5` rendering inside a compound word breakdown.

## Builder-Check Calls Settled
- **Disabled auto-Gemini in `vite.config.js` (our call):** prevents local `.env` from overwriting vetted offline Thai translations on `npm run dev` / `npm run build`; `npm run translate` stays available manually.
- **Spillover preserves 10 reviews & avoids unbadged `yesterday` repeats (our call):** compute `effectiveGrid` before review selection and spill `fresh` within the same JLPT level before falling back to Tier 4.

## Left to the Builder
- Exact parallel batching script (`run_workflow`) chunk size, model tier, retry logic, and automated QA heuristics for re-translating all 4,124 words and auditing 2,136 kanji glosses.
- Exact `sync.mjs` CLI arguments/flags for loading local `.cache/` copies vs fetching upstream URLs cleanly.
- Exact reading disambiguation entries in `preferred_kana` and `src/data/preferred.json` for homographs and single-kanji words.
