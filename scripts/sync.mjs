import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { toHiragana } from 'wanakana'

const file = process.argv[2]
async function download() {
  const result = await fetch('https://kanjiapi.dev/kanjiapi_full.zip')
  if (!result.ok) throw new Error('KanjiAPI HTTP ' + result.status)
  return new Uint8Array(await result.arrayBuffer())
}

const archive = file ? await readFile(file) : await download()
const filename = 'kanjiapi_full.json'
const extracted = unzipSync(archive, {filter: item => item.name === filename})
const { kanjis, words } = JSON.parse(strFromU8(extracted[filename]))
const cards = Object.values(kanjis)
  .filter(k => [1, 2, 3, 4].includes(k.jlpt))
  .map(({ kanji, jlpt, on_readings, kun_readings, meanings, stroke_count }) => ({
    kanji, level: jlpt, on: on_readings, kun: kun_readings, meanings, strokes: stroke_count
  }))

if (cards.length < 100 || new Set(cards.map(c => c.kanji)).size !== cards.length ||
    cards.some(c => !c.meanings.length || !(c.on.length || c.kun.length))) {
  throw new Error('KanjiAPI returned an incomplete dataset')
}
// Rank complete JMdict variants. Frequency tags belong to spellings and readings,
// so matching the entire written form matters even when the first kanji matches.
function priority(tags) {
  const rank = Number(tags.find(t => t.startsWith('nf'))?.slice(2) ?? 65)
  return rank - (tags.includes('ichi1') ? 42 : 0) - (tags.includes('spec1') ? 25 : 0)
    - (tags.includes('news1') ? 15 : 0) - (tags.length ? 1 : 0)
}

const levels = new Map(cards.map(c=>[c.kanji,c.level]))
const source = await readFile('scripts/vocabulary.tsv','utf8')
const vocabulary = []
const missing = []
for (const row of source.trim().split(/\r?\n/)) {
  const [kanji, preferred, thai] = row.split('\t')
  if (!/^[\p{Script=Han}]{1,3}$/u.test(kanji) || !thai || ![...kanji].every(k=>levels.has(k))) {
    throw new Error('Ineligible vocabulary entry ' + kanji)
  }
  const matches = []
  for (const entry of words[kanji[0]]) {
    for (const v of entry.variants) {
      if (v.written !== kanji) continue
      const kana = toHiragana(v.pronounced)
      matches.push({kana,rank:priority(v.priorities),meanings:entry.meanings[0].glosses.slice(0,4)})
    }
  }
  const best = matches.sort((a,b)=>a.rank-b.rank).find(m=>!preferred || m.kana===preferred)
  if (!best) {
    missing.push([kanji,preferred,matches.map(m=>m.kana)])
    continue
  }
  const level = Math.min(...[...kanji].map(k=>levels.get(k)))
  vocabulary.push({kanji, level, kana:best.kana, meanings:best.meanings, thai})
}
if (missing.length) throw new Error('No KanjiAPI word match ' + JSON.stringify(missing))
if (new Set(vocabulary.map(c=>c.kanji)).size !== vocabulary.length) throw new Error('Duplicate vocabulary')
await mkdir('src/data', {recursive:true})
await writeFile('src/data/kanji.json', JSON.stringify(cards))
await writeFile('src/data/words.json', JSON.stringify(vocabulary))
console.log('KanjiAPI', cards.length, 'characters')
console.log('Words by length', [1,2,3].map(n=>vocabulary.filter(w=>w.kanji.length===n).length))
for (const level of [1,2,3,4]) console.log('N' + level, cards.filter(c => c.level === level).length)
