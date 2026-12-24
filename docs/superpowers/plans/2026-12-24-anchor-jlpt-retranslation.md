# AnchorI Vocabulary Migration, Real JLPT Word Levels & Full Thai Retranslation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate Kanji Day's kanji and vocabulary dataset to `AnchorI/jlpt-kanji-dictionary` (2,136 Joyo kanji + 4,124 authentic JLPT N4–N1 words via `Bluskyo/JLPT_Vocabulary`), freshly re-translate 100% of all words and kanji glosses into natural everyday Thai using full multi-sense dictionary context, and add graceful cell spillover so narrow custom mixes work reliably.

**Architecture:** `scripts/vocabulary.tsv` expands from 3 columns to 4 (`kanji\tpreferred_kana\tlevel\tthai`) so each word carries its verified JLPT N4–N1 level explicitly rather than deriving it from constituent kanji. `scripts/sync.mjs` combines `AnchorI/jlpt-kanji-dictionary` (Joyo kanji JLPT levels + vocabulary membership), `kanjiapi_full.zip` (`on`/`kun`, strokes, multi-sense JMdict glosses, priority rankings), and `scripts/vocabulary.tsv` to emit `src/data/kanji.json` and `src/data/words.json`, while `src/study.js` computes a capacity-clamped `effectiveGrid` before drawing reviews and fresh cards.

**Tech Stack:** Node.js (ESM, `node:test`), React 19, Vite 8, Tailwind CSS 4, `fflate`, `wanakana`, Playwright, `run_workflow` (parallel Python/agent orchestration for bulk Thai re-translation).

**Spec:** `docs/superpowers/specs/2026-12-24-anchor-jlpt-retranslation-design.md`

## Global Constraints
- Strictly **N4–N1 words only** (`4,124` words from `AnchorI/jlpt-kanji-dictionary` ∩ `Bluskyo/JLPT_Vocabulary` MIT: `N4` 284 [`71/195/18`], `N3` 1,074 [`255/804/15`], `N2` 895 [`48/789/58`], `N1` 1,871 [`199/1630/42`]); exclude all N5 words (`Math.max(levels) === 5`) and all non-JLPT words.
- Kanji dataset contains all **2,136 Joyo kanji** from `AnchorI/jlpt-kanji.json` (`levels 1..5`, mapping `剥` `null` → `1`), each with `on`/`kun`/`strokes` from `kanjiapi_full.zip` and a short Thai gloss in `src/data/thai.json`.
- Every word's `thai` must contain Thai (`/[ก-ฮ]/`), be concise (`1..38` chars, no Latin/tabs/newlines), and reflect the primary everyday Japanese meaning across all JMdict senses + AnchorI English/Russian glosses.
- `src/data/gemini.json` remains `{}`; `vite.config.js` must not auto-invoke `prepareTranslations(env)` during `dev` or `build` (`npm run translate` remains explicit opt-in).
- Deck size stays `100` unique words, `DEFAULT_MIX` stays `{ levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }` with zero spillover, and mobile/desktop layouts stay zero-overflow across `320px`–`1440px`.

## Review Focus
1. **Extreme custom mixes exceeding small real-JLPT cells** (`N3=100 & 3-kanji=100` [15 words], `N4=100 & 3-kanji=100` [18 words], `N2=100 & 1-kanji=100` [48 words], `N1=100 & 3-kanji=100` [42 words]) across 20 consecutive draws: must return 100 unique words, exact JLPT level count, 10 reviews on Day 2+, and zero unbadged `yesterday` repeats (pinned in Task 3).
2. **Legacy `localStorage` decks/bookmarks referencing removed N5 or non-JLPT words** (e.g., `会社`, `副官`): must never crash `withDay`/`newSet` (unknown `yesterday` cards ignored safely in review selection) or UI rendering (pinned in Tasks 3 and 4).
3. **N5 constituent kanji inside N4–N1 compounds** (e.g., `人間` N3 containing `人`/`間` N5): `card.parts` must resolve every char with Thai gloss and render `.lvl5` badge cleanly (pinned in Tasks 2 and 4).
4. **Local `.env` containing `GEMINI_API_KEY` during `npm run build`**: must complete cleanly without invoking Gemini or modifying `src/data/gemini.json` (pinned in Task 4).
5. **Multi-sense traps and homographs** (`運転`, `和`, `商`, `配偶者`, `日本`, `眼鏡`, `冷蔵庫`): primary reading and Thai gloss must reflect everyday usage rather than archaic or sense-0-only glosses (pinned in Task 2).

---

### Task 1: Upgrade `scripts/sync.mjs` for AnchorI + Multi-Sense JMdict + 4-Column `vocabulary.tsv`

**Files:**
- Modify: `scripts/sync.mjs`
- Test: `tests/sync.test.js` (new unit test covering `parseVocabularyRow`, `normalizeKanjiLevel`, and multi-sense `collectGlosses`)

**Interfaces:**
- Consumes: `.cache/jlpt-kanji-dictionary/{jlpt-kanji.json,dictionary_part_1..4.json}` (or GitHub raw URLs), `.cache/kanjiapi_full.zip` (or `kanjiapi.dev`), and 4-column `scripts/vocabulary.tsv` (`kanji\tpreferred\tlevel\tthai`).
- Produces: exported pure helpers in `scripts/sync.mjs` (`normalizeKanjiLevel(jlpt)`, `parseVocabularyRow(line)`, `collectGlosses(entry)`) and CLI entry (`import.meta.main`) writing `src/data/kanji.json` (2,136 Joyo kanji, levels `1..5`) and `src/data/words.json` (words with explicit `level` in `1..4`, multi-sense `meanings`, AnchorI membership validated).

- [ ] **Step 1: Write failing unit tests in `tests/sync.test.js`**

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeKanjiLevel, parseVocabularyRow, collectGlosses } from '../scripts/sync.mjs'

test('normalizeKanjiLevel parses N5..N1 and maps null Joyo kanji to 1', () => {
  assert.equal(normalizeKanjiLevel('N5'), 5)
  assert.equal(normalizeKanjiLevel('N4'), 4)
  assert.equal(normalizeKanjiLevel('N1'), 1)
  assert.equal(normalizeKanjiLevel(null), 1)
})

test('parseVocabularyRow validates 4-column TSV with explicit level 1..4', () => {
  assert.deepEqual(parseVocabularyRow('運転\tうんてん\t4\tการขับรถ / การเดินเครื่อง'), {
    kanji: '運転', preferred: 'うんてん', level: 4, thai: 'การขับรถ / การเดินเครื่อง'
  })
  assert.throws(() => parseVocabularyRow('学校\tがっこう\t5\tโรงเรียน'))
  assert.throws(() => parseVocabularyRow('運転\t\tการขับรถ'))
})

test('collectGlosses merges glosses across multiple JMdict senses up to 8 unique entries', () => {
  const entry = {
    meanings: [
      { glosses: ['operation (of a machine)', 'running', 'working'] },
      { glosses: ['driving'] },
      { glosses: ['working (capital)', 'running'] }
    ]
  }
  const glosses = collectGlosses(entry)
  assert.ok(glosses.includes('operation (of a machine)'))
  assert.ok(glosses.includes('driving'))
  assert.equal(new Set(glosses).size, glosses.length)
  assert.ok(glosses.length <= 8)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/sync.test.js`
Expected: FAIL (`scripts/sync.mjs` does not export `normalizeKanjiLevel`, `parseVocabularyRow`, `collectGlosses` and executes top-level I/O on import).

- [ ] **Step 3: Refactor and update `scripts/sync.mjs`**

Export `normalizeKanjiLevel(jlpt)`, `parseVocabularyRow(line)`, and `collectGlosses(entry)`, and guard CLI execution with `if (import.meta.main)`. In `syncData`:
- Load `jlpt-kanji.json` and `dictionary_part_1..4.json` from local `.cache/jlpt-kanji-dictionary` (or `--anchor <dir>` / GitHub raw `AnchorI/jlpt-kanji-dictionary/main/`).
- Load `kanjiapi_full.zip` from `.cache/kanjiapi_full.zip` (or CLI arg / `https://kanjiapi.dev/kanjiapi_full.zip`).
- Build `cards` for all 2,136 AnchorI kanji using `normalizeKanjiLevel(k.jlpt)` for `level`, and `on_readings`, `kun_readings`, `meanings`, `stroke_count` from KanjiAPI.
- Validate each 4-column `scripts/vocabulary.tsv` row: 1–3 Han chars, every constituent kanji in `cards`, `level` in `{1,2,3,4}`, `kanji` exists in AnchorI `dictionary_part_1..4.json`, reading matches a JMdict/AnchorI variant (preferring `preferred` if non-empty, else priority-ranked JMdict variant, falling back to AnchorI reading if JMdict lacks the variant), and `meanings` comes from `collectGlosses(entry)` (falling back to AnchorI `glossary_en` stripped of Japanese example sentences).
- Write `src/data/kanji.json` and `src/data/words.json` and log counts by length and JLPT level (`N4..N1` words and `N5..N1` kanji).

- [ ] **Step 4: Run `tests/sync.test.js` to verify it passes**

Run: `node --test tests/sync.test.js`
Expected: PASS (3/3).

- [ ] **Step 5: Commit Task 1**

Run: `git add scripts/sync.mjs tests/sync.test.js && git commit -m "feat: update sync script for AnchorI Joyo kanji, multi-sense JMdict, and explicit word levels"`

---

### Task 2: Build 4,124-Word JLPT N4–N1 Dataset, Retranslate 100% of Words & 2,136 Kanji Glosses, Sync & Verify Data

**Files:**
- Modify: `scripts/vocabulary.tsv` (4,124 rows, 4-column TSV)
- Modify: `src/data/thai.json` (all 2,136 Joyo kanji glosses)
- Modify: `src/data/preferred.json` (audit any N5/Joyo single-kanji preferred readings)
- Regenerate: `src/data/kanji.json`, `src/data/words.json`
- Verify: `src/data/gemini.json` stays `{}`
- Modify: `tests/data.test.js`

**Interfaces:**
- Consumes: `scripts/sync.mjs` CLI (`npm run sync`), `.cache/jlpt-kanji-dictionary/`, `.cache/bluskyo-jlpt-vocab.json`, `.cache/kanjiapi_full.zip`.
- Produces: verified `scripts/vocabulary.tsv` (4,124 JLPT N4–N1 rows), `src/data/thai.json` (2,136 Joyo kanji), `src/data/kanji.json` (2,136 kanji, levels 1..5), `src/data/words.json` (4,124 words, levels 1..4), and passing `tests/data.test.js`.

- [ ] **Step 1: Write a scratch prep script to extract the exact 4,124 JLPT N4–N1 words with full context**

Create `<scratch>/prepare_4124.mjs` that intersects `Bluskyo/JLPT_Vocabulary` (`Math.max(levels)` in `{4,3,2,1}`, strictly excluding `5`) with `AnchorI/jlpt-kanji-dictionary` (1–3 Han chars, all constituent chars in `AnchorI/jlpt-kanji.json`), selects the canonical reading (matching Bluskyo's non-する reading when valid in JMdict/AnchorI, else JMdict priority reading, else AnchorI reading), attaches ALL JMdict senses (`meanings`) + AnchorI `glossary_en` + `glossary_ru`, and writes `<scratch>/words_to_translate.json` (4,124 entries) plus `<scratch>/kanji_to_audit.json` (the ~251 newly added N5/Joyo kanji plus all 2,136 Joyo kanji for gloss audit). Verify exact counts: `N4: 284 (71/195/18)`, `N3: 1,074 (255/804/15)`, `N2: 895 (48/789/58)`, `N1: 1,871 (199/1630/42)`, total `4,124`.

- [ ] **Step 2: Run parallel `run_workflow` batch re-translation of all 4,124 words and audit of missing/awkward kanji glosses**

Write `<scratch>/retranslate_workflow.py` and run via `run_workflow`:
- Phase 1 ("Kanji Glosses"): translate all newly added N5/Joyo kanji (~251 chars) and audit/fix awkward single-character glosses across all 2,136 kanji in parallel batches.
- Phase 2 ("Vocabulary Retranslation"): fan out over the 4,124 words in ~28 parallel batches (~150 words/batch) using structured JSON output (`kanji -> thai`), giving each worker `kanji`, `kana`, `level`, full multi-sense JMdict `senses`, and AnchorI `glossary_en`/`glossary_ru`, with strict instructions:
  - Translate fresh from the Japanese word + reading + all senses (never pick an archaic/math-only sense 0 over the everyday meaning).
  - Concise flashcard gloss in natural Thai (`1..38` chars, `/[ก-ฮ]/`, no Latin/romaji/numbering/tabs/newlines).
  - When a word has two equally essential everyday meanings (e.g., `運転` → `การขับรถ / การเดินเครื่อง`), separate cleanly with ` / `.
- Phase 3 ("Automated + Spot QA"): run automated validation script checking every entry (count === 4,124, valid Thai, length <= 38, no Latin/English/Japanese leakage, no empty strings) + a dedicated reviewer pass over high-risk words (all 1-kanji words, multi-sense words where JMdict has >= 3 senses, and words whose new Thai differs sharply from old Thai or English senses) to catch and fix any mistranslations.

- [ ] **Step 3: Write `scripts/vocabulary.tsv`, update `src/data/thai.json` and `src/data/preferred.json`, and run `npm run sync`**

- Assemble `scripts/vocabulary.tsv` (sorted cleanly, 4 columns: `kanji\tpreferred\tlevel\tthai`) and `src/data/thai.json` (all 2,136 Joyo kanji).
- Run `npm run sync` to compile `src/data/kanji.json` and `src/data/words.json`.
- Confirm `src/data/gemini.json` is `{}`.

- [ ] **Step 4: Update `tests/data.test.js` with exact assertions for the new dataset and run it**

Update `tests/data.test.js` assertions:
- `words.length === 4124` (exact verified JLPT N4–N1 count), every `level` in `[1, 2, 3, 4]`, every constituent kanji exists in `kanji.json`, `thai` matches `/[ก-ฮ]/`, no Latin/tabs/newlines, `thai.length <= 38`.
- Exact level totals: `N4 === 284`, `N3 === 1074`, `N2 === 895`, `N1 === 1871`.
- N5 words excluded (`!byWord.has('学校')`, `!byWord.has('会社')`, `!byWord.has('仕事')`) and non-JLPT words excluded (`!byWord.has('副官')`, `!byWord.has('公使')`, `!byWord.has('死力')`).
- Authentic JLPT word levels verified: `歴史` → `4`, `運転` → `4`, `環境` → `3`, `配偶者` → `1`, `弁護士` → `1` (or actual Bluskyo level — pin exact verified value from `Bluskyo`).
- First-sense trap regressions fixed: `運転` contains `ขับรถ`, `和` does not equal `ผลรวม`, `商` does not equal `ผลหาร`, `配偶者` contains `คู่สมรส`.
- `kanji.json`: exact length `2136`, levels `[1, 2, 3, 4, 5]` (including N5 `'人'`, `'一'` for compound breakdown `card.parts`), `剥` has `level: 1`, and every char in `kanji.json` has a Thai gloss in `thai.json`.

Run: `node --test tests/data.test.js tests/sync.test.js`
Expected: PASS.

- [ ] **Step 5: Commit Task 2**

Run: `git add scripts/vocabulary.tsv src/data/kanji.json src/data/words.json src/data/thai.json src/data/preferred.json tests/data.test.js && git commit -m "feat: switch to AnchorI JLPT N4-N1 vocabulary (4,124 words) with 100% re-translated Thai"`

---

### Task 3: Graceful Cell Spillover in `src/study.js` + Comprehensive Unit Tests

**Files:**
- Modify: `src/study.js`
- Modify: `tests/study.test.js`

**Interfaces:**
- Consumes: `src/data/words.json` (4,124 words with real JLPT cells where `N4_3=18`, `N3_3=15`, `N2_1=48`, `N2_3=58`, `N1_3=42`).
- Produces: updated `drawSet` inside `src/study.js` (exported behavior via `withDay` and `newSet`) guaranteeing 100 unique cards, exact JLPT level totals, 10 reviews on Day 2+ (for compatible mixes), zero unbadged `yesterday` repeats when same-level pool `>= 190`, and zero spillover under `DEFAULT_MIX`.

- [ ] **Step 1: Write failing tests in `tests/study.test.js`**

Update/add tests in `tests/study.test.js`:
1. Update the narrow-mix test to cover ALL four extreme small-cell mixes (`N4=100 & 3-kanji=100`, `N3=100 & 3-kanji=100`, `N2=100 & 1-kanji=100`, `N1=100 & 3-kanji=100`) across 20 consecutive draws each: assert `cards.length === 100`, `new Set(cards).size === 100`, exact level count (`100` for target level, `0` for others), `reviews.length === (day === 1 ? 0 : 10)`, `reviews` subset of `previous` and disjoint from `previousReviews`, and `new Set(cards.filter(k => previous.includes(k)))` equals `new Set(reviews)` (zero unbadged `yesterday` repeats!).
2. Add test for legacy `yesterday` cards no longer present in `pool` (e.g., `会社`, `副官`): `withDay` / `newSet` ignores unknown `yesterday` IDs cleanly without crashing and still draws 100 valid words from `pool`.
3. Update `subPool` in the cycle-boundary test (since real N4/N3 3-kanji cells have `< 110` words, build a synthetic representative 4×3 `subPool` of 110 words/cell or run full-pool `DEFAULT_MIX` checks where `all.size > 3000` over 100 draws) and update single-kanji paired-reading test examples so every probed word exists in the new 4,124-word `words.json`.

- [ ] **Step 2: Run `tests/study.test.js` to verify new spillover tests fail**

Run: `node --test tests/study.test.js`
Expected: FAIL with `Error: Insufficient vocabulary for the daily mix` on extreme mixes.

- [ ] **Step 3: Implement `effectiveGrid` and same-level spillover in `src/study.js`**

Add helper `clampGridToCapacity(grid, buckets)` in `src/study.js`:
- Start with `eff[i][j] = Math.min(grid[i][j], buckets[i][j].length)` and compute per-row `shortfall = grid[i][j] - eff[i][j]`.
- Distribute each row's `shortfall` across other lengths `j'` in the **same row `i`** with remaining capacity `buckets[i][j'].length - eff[i][j'] > 0` (largest remaining capacity first, breaking ties deterministically/randomly). Only if an entire row `i` lacks capacity (impossible for N4–N1 since all have `>= 284`), spill to adjacent rows.
- In `drawSet`:
  - Replace `grid` with `effectiveGrid = clampGridToCapacity(grid, buckets)` for review selection and fresh allocation.
  - When filling `fresh` for `(i, j)`, run Tiers 1–3 (`!seen && !recent && !yesterday`, cell cycle reset `!yesterday && !recent`, `!yesterday`). If `picked.length < quota`, spill the remaining shortfall into other lengths `j' != j` of the **same level `i`** using Tiers 1–3 (avoiding `used` and `yesterday`!) before falling back to Tier 4 (`!chosen.has(k)`).

- [ ] **Step 4: Run all unit tests (`npm test`) to verify everything passes**

Run: `npm test`
Expected: PASS (0 failures across all `tests/*.test.js`).

- [ ] **Step 5: Commit Task 3**

Run: `git add src/study.js tests/study.test.js && git commit -m "feat: add graceful same-level cell spillover in daily sampler"`

---

### Task 4: Disable Auto-Gemini in Vite, Add `.lvl5` Badge Styling, Update Copy/Docs/Attribution & Full Verification

**Files:**
- Modify: `vite.config.js`
- Modify: `src/styles.css`
- Modify: `src/Cards.jsx`
- Modify: `src/App.jsx`
- Modify: `public/licenses.txt`
- Modify: `README.md`
- Modify: `tests/app.spec.js`

**Interfaces:**
- Consumes: `src/data/kanji.json` (levels `1..5`), `src/data/words.json` (4,124 words, levels `1..4`), `src/study.js`.
- Produces: clean Vite build that never touches `GEMINI_API_KEY`, `.lvl5` badge styling for N5 constituent kanji in `card.parts`, accurate Thai UI labels/attributions, and passing E2E suite across desktop and mobile (`320px`–`1440px`).

- [ ] **Step 1: Update `vite.config.js` to remove automatic `prepareTranslations` hooks**

Remove `loadEnv`, `prepareTranslations` import, `if (command === 'build') ...`, and the `prepare-dictionary` dev plugin from `vite.config.js` (leaving `scripts/translate.mjs` and `npm run translate` untouched for manual opt-in).

- [ ] **Step 2: Add `.lvl5` styling in `src/styles.css` and update UI copy/attribution in `src/Cards.jsx`, `src/App.jsx`, `public/licenses.txt`, `README.md`**

- `src/styles.css`: add `.lvl5 {--tint:#e8f7f5;--text:#0f6b63;--dot:#14b8a6}` right above `.lvl4`.
- `src/Cards.jsx`:
  - `<Level>` `title="ระดับ JLPT"`
  - Settings info line: `"ระดับคำศัพท์อิงตามมาตรฐาน JLPT N4–N1"`
- `src/App.jsx`: update footer to attribute `AnchorI/jlpt-kanji-dictionary`, `Bluskyo/JLPT_Vocabulary`, `KanjiAPI`, and `EDRDG` (JMdict & KANJIDIC).
- `public/licenses.txt`: add MIT license attribution entries for `AnchorI/jlpt-kanji-dictionary` and `Bluskyo/JLPT_Vocabulary`.
- `README.md`: update vocabulary table (exact 4,124 counts by length & JLPT level), data sources section, and note that `npm run translate` is manual opt-in only.

- [ ] **Step 3: Update `tests/app.spec.js` to cover `.lvl5` compound breakdown and legacy removed-word bookmark resilience**

In `tests/app.spec.js`:
- Verify that opening a compound word containing an N5 kanji (e.g., searching/opening a word with an N5 constituent char from `words.json`) renders `.more-readings .level.lvl5` with visible Thai gloss.
- Verify that a legacy bookmark referencing a removed word (e.g., `'副官'`) alongside a valid saved word renders cleanly in `#saved` without crashing.

- [ ] **Step 4: Run full verification suite (fresh evidence)**

Run in order:
1. `npm test` — Expected: 0 failures.
2. `npm run build` (WITH existing `.env` untouched!) — Expected: exits 0 in ~1–2s, zero Gemini logs, `git diff src/data/gemini.json` is empty (`{}`).
3. `$env:CHROMIUM_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'; npm run test:ui` — Expected: all Playwright tests pass across desktop and mobile (`320px`–`1440px`).
4. `git status -sb` — Expected: only intended tracked files modified.

- [ ] **Step 5: Commit Task 4**

Run: `git add vite.config.js src/styles.css src/Cards.jsx src/App.jsx public/licenses.txt README.md tests/app.spec.js docs/superpowers/specs/2026-12-24-anchor-jlpt-retranslation-design.md docs/superpowers/plans/2026-12-24-anchor-jlpt-retranslation.md && git commit -m "feat: disable auto-Gemini in Vite, add N5 part badge styling, update attribution and E2E tests"`
