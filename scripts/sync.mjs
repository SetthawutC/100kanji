import { existsSync } from 'node:fs'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { toHiragana } from 'wanakana'

const ANCHOR_BASE = 'https://raw.githubusercontent.com/AnchorI/jlpt-kanji-dictionary/main/'
const ANCHOR_FILES = [
  'jlpt-kanji.json',
  'dictionary_part_1.json',
  'dictionary_part_2.json',
  'dictionary_part_3.json',
  'dictionary_part_4.json'
]

export function normalizeKanjiLevel(jlpt) {
  if (jlpt == null) return 1
  const match = /^N([1-5])$/.exec(String(jlpt))
  if (!match) throw new Error('Invalid kanji JLPT level: ' + jlpt)
  return Number(match[1])
}

export function parseVocabularyRow(row) {
  const parts = row.split('\t')
  if (parts.length !== 4) throw new Error('Invalid vocabulary row (expected 4 columns): ' + row)
  const [kanji, preferred, rawLevel, thai] = parts
  const level = Number(rawLevel)
  if (!/^[\p{Script=Han}]{1,3}$/u.test(kanji) || !thai || ![1, 2, 3, 4].includes(level)) {
    throw new Error('Ineligible vocabulary entry ' + kanji)
  }
  return { kanji, preferred, level, thai }
}

export function collectGlosses(entry, maxTotal = 8) {
  const out = []
  const seen = new Set()
  for (let i = 0; i < (entry?.meanings?.length ?? 0) && out.length < maxTotal; i++) {
    const cap = i === 0 ? 3 : 2
    let taken = 0
    for (const gloss of entry.meanings[i].glosses ?? []) {
      if (taken >= cap || out.length >= maxTotal) break
      if (!seen.has(gloss)) {
        seen.add(gloss)
        out.push(gloss)
        taken++
      }
    }
  }
  return out
}

function cleanAnchorGlosses(entries) {
  const out = []
  const seen = new Set()
  const hasJa = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u
  for (const entry of entries) {
    const list = entry.glossary_en ?? []
    for (let i = 0; i < list.length && out.length < 8; i++) {
      const text = list[i]
      if (hasJa.test(text)) {
        // AnchorI pairs a Japanese Tatoeba sentence with its English translation on the next line.
        i++
        continue
      }
      if (text && !seen.has(text)) {
        seen.add(text)
        out.push(text)
      }
    }
  }
  return out
}

// Rank complete JMdict variants. Frequency tags belong to spellings and readings,
// so matching the entire written form matters even when the first kanji matches.
function priority(tags) {
  const rank = Number(tags.find(t => t.startsWith('nf'))?.slice(2) ?? 65)
  return rank - (tags.includes('ichi1') ? 42 : 0) - (tags.includes('spec1') ? 25 : 0)
    - (tags.includes('news1') ? 15 : 0) - (tags.length ? 1 : 0)
}

async function readAnchorJson(name, anchorDir) {
  if (anchorDir) {
    const localPath = join(anchorDir, name)
    if (existsSync(localPath)) return JSON.parse(await readFile(localPath, 'utf8'))
  }
  const result = await fetch(ANCHOR_BASE + name)
  if (!result.ok) throw new Error('AnchorI HTTP ' + result.status + ' for ' + name)
  return result.json()
}

async function readKanjiApiArchive(file) {
  if (file) return readFile(file)
  if (existsSync('.cache/kanjiapi_full.zip')) return readFile('.cache/kanjiapi_full.zip')
  const result = await fetch('https://kanjiapi.dev/kanjiapi_full.zip')
  if (!result.ok) throw new Error('KanjiAPI HTTP ' + result.status)
  return new Uint8Array(await result.arrayBuffer())
}

async function syncData(argv) {
  let kapiFile = null
  let anchorDir = existsSync('.cache/jlpt-kanji-dictionary') ? '.cache/jlpt-kanji-dictionary' : null
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--anchor' && argv[i + 1]) anchorDir = argv[++i]
    else if (!argv[i].startsWith('--')) kapiFile = argv[i]
  }

  const [anchorKanji, ...anchorParts] = await Promise.all(
    ANCHOR_FILES.map(name => readAnchorJson(name, anchorDir))
  )
  const archive = await readKanjiApiArchive(kapiFile)
  const filename = 'kanjiapi_full.json'
  const extracted = unzipSync(archive, { filter: item => item.name === filename })
  const { kanjis: kapiKanjis, words: kapiWords } = JSON.parse(strFromU8(extracted[filename]))

  const cards = anchorKanji.map(item => {
    const k = kapiKanjis[item.kanji]
    if (!k) throw new Error('Missing KanjiAPI entry for AnchorI kanji ' + item.kanji)
    return {
      kanji: item.kanji,
      level: normalizeKanjiLevel(item.jlpt),
      on: k.on_readings,
      kun: k.kun_readings,
      meanings: k.meanings,
      strokes: k.stroke_count
    }
  })

  if (cards.length < 2000 || new Set(cards.map(c => c.kanji)).size !== cards.length ||
      cards.some(c => !c.meanings.length || !(c.on.length || c.kun.length))) {
    throw new Error('Incomplete Joyo kanji dataset')
  }

  const anchorDict = new Map()
  for (const part of anchorParts) {
    for (const entry of part) {
      if (!/^[\p{Script=Han}]{1,3}$/u.test(entry.kanji)) continue
      if (!anchorDict.has(entry.kanji)) anchorDict.set(entry.kanji, [])
      anchorDict.get(entry.kanji).push(entry)
    }
  }

  const levels = new Map(cards.map(c => [c.kanji, c.level]))
  const source = await readFile('scripts/vocabulary.tsv', 'utf8')
  const vocabulary = []
  const missing = []
  for (const row of source.trim().split(/\r?\n/)) {
    const { kanji, preferred, level, thai } = parseVocabularyRow(row)
    if (![...kanji].every(k => levels.has(k))) {
      throw new Error('Vocabulary contains non-Joyo kanji ' + kanji)
    }
    const anchorEntries = anchorDict.get(kanji)
    if (!anchorEntries?.length) {
      missing.push([kanji, 'not in AnchorI'])
      continue
    }
    const matches = []
    for (const entry of kapiWords[kanji[0]] ?? []) {
      for (const v of entry.variants) {
        if (v.written !== kanji) continue
        const kana = toHiragana(v.pronounced)
        matches.push({ kana, rank: priority(v.priorities), meanings: collectGlosses(entry) })
      }
    }
    matches.sort((a, b) => a.rank - b.rank)
    let best = matches.find(m => !preferred || m.kana === preferred)
    if (!best) {
      const fallbackEntry = anchorEntries.find(e => !preferred || toHiragana(e.reading) === preferred)
      if (fallbackEntry) {
        const glosses = cleanAnchorGlosses(anchorEntries)
        best = { kana: toHiragana(fallbackEntry.reading), meanings: glosses.length ? glosses : [thai] }
      }
    }
    if (!best) {
      missing.push([kanji, preferred, matches.map(m => m.kana)])
      continue
    }
    vocabulary.push({ kanji, level, kana: best.kana, meanings: best.meanings, thai })
  }
  if (missing.length) throw new Error('Unmatched vocabulary entries ' + JSON.stringify(missing.slice(0, 20)))
  if (new Set(vocabulary.map(c => c.kanji)).size !== vocabulary.length) throw new Error('Duplicate vocabulary')

  await mkdir('src/data', { recursive: true })
  await writeFile('src/data/kanji.json', JSON.stringify(cards))
  await writeFile('src/data/words.json', JSON.stringify(vocabulary))
  console.log('AnchorI Joyo kanji', cards.length, 'characters')
  for (const level of [5, 4, 3, 2, 1]) console.log('Kanji N' + level, cards.filter(c => c.level === level).length)
  console.log('Words total', vocabulary.length, 'by length', [1, 2, 3].map(n => vocabulary.filter(w => w.kanji.length === n).length))
  for (const level of [4, 3, 2, 1]) console.log('Words N' + level, vocabulary.filter(w => w.level === level).length)
}

if (import.meta.main) {
  await syncData(process.argv.slice(2))
}
