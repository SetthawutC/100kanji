import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dayKey, withDay, newSet, decksForDay, reading, makeEntry, filterCards } from '../src/study.js'

const pool = readFileSync('scripts/vocabulary.tsv','utf8').trim().split(/\r?\n/).map(row=>row.split('\t')[0])

test('a local calendar day stays stable across visits, including after a skipped date', () => {
  assert.equal(dayKey(new Date(2026,11,31,23,59)), '2026-12-31')
  assert.equal(dayKey(new Date(2027,0,1,0,0)), '2027-01-01')
  const a = withDay({},'2026-12-31',pool)
  const b = withDay(a,'2027-01-02',pool)
  assert.equal(Object.keys(b.days).length,2)
  assert.deepEqual(withDay(b,'2026-12-31',pool).days['2026-12-31'],a.days['2026-12-31'])
  assert.notDeepEqual(a.days['2026-12-31'].cards,pool.slice(0,100))
})

test('reroll replaces the current set number, next set advances it, and both preserve every prior draw', () => {
  const today = '2026-12-23'
  const initial = withDay({}, today, pool)
  const first = initial.days[today].cards
  const rerolled = newSet(initial, today, pool, 'reroll')
  const advanced = newSet(rerolled, today, pool, 'next')
  const decks = decksForDay(advanced.days[today])
  assert.equal(decks.length, 3)
  assert.deepEqual(decks.map(deck => deck.number), [1, 1, 2])
  assert.equal(decks[0].replaced, true)
  assert.equal(decks[1].replaced, false)
  assert.deepEqual(decks[0].cards, first)
  assert.deepEqual(decks[1].cards, rerolled.days[today].cards)
  assert.equal(new Set(decks.flatMap(deck => deck.cards)).size, 280)
  assert.equal(withDay(advanced, today, pool), advanced)
  const tomorrow = withDay(advanced, '2026-12-24', pool)
  const daily = tomorrow.days['2026-12-24']
  assert.equal(daily.number, 1)
  assert.equal(daily.cards.filter(word => decks[2].cards.includes(word)).length, 10)
  assert.equal(new Set([...decks.flatMap(deck => deck.cards), ...daily.cards]).size, 370)
})

test('many manual draws share the same 25/50/25 mix and recency history across cycle boundaries', () => {
  const today = '2026-12-23'
  let state = withDay({}, today, pool)
  const all = new Set(state.days[today].cards)
  const recent = [state.days[today].cards]
  for (let i=1; i<100; i++) {
    state = newSet(state, today, pool, i%2 ? 'next' : 'reroll')
    const {cards, reviews} = state.days[today]
    assert.equal(cards.length, 100)
    assert.equal(new Set(cards).size, 100)
    assert.deepEqual([1,2,3].map(n=>cards.filter(word=>word.length===n).length), [25,50,25])
    assert.equal(reviews.length, 10)
    assert.deepEqual(new Set(cards.filter(word=>recent.at(-1).includes(word))),new Set(reviews))
    const recentWords = new Set(recent.flat())
    assert.equal(cards.filter(word=>recentWords.has(word)).length,10)
    if (i<30) assert.equal(cards.filter(word=>all.has(word)).length,10)
    cards.forEach(word=>all.add(word))
    if (i===30) assert.equal(all.size,2800)
    recent.push(cards)
    if (recent.length>21) recent.shift()
  }
  assert.equal(decksForDay(state.days[today]).length,100)
})

test('100 distinct words in a shuffled 25/50/25 mix with exactly 10 reviews across cycle boundaries', () => {
  let state = {}
  const seen = new Set()
  let previous = []
  const recent = []
  for (let day = 1; day <= 100; day++) {
    state = withDay(state, String(day), pool)
    const {cards,reviews} = state.days[day]
    assert.equal(cards.length,100)
    assert.equal(new Set(cards).size,100)
    assert.deepEqual([1,2,3].map(n=>cards.filter(k=>k.length===n).length),[25,50,25])
    assert.ok(cards.every(k=>pool.includes(k)))
    assert.ok(new Set(cards.slice(0,25).map(k=>k.length)).size>1)
    const repeated = cards.filter(k=>previous.includes(k))
    assert.equal(repeated.length,day===1?0:10)
    assert.deepEqual(new Set(reviews),new Set(repeated))
    if (day>1 && day<=30) assert.equal(cards.filter(k=>seen.has(k)).length,10)
    const lastThreeWeeks = new Set(recent.flat())
    if (day>1) assert.equal(cards.filter(k=>lastThreeWeeks.has(k)).length,10)
    recent.push(cards)
    if (recent.length>21) recent.shift()
    cards.forEach(k=>seen.add(k))
    if (day===31) assert.equal(seen.size,2800)
    previous = cards
  }
  assert.equal(seen.size,pool.length)
})

test('convert dictionary notation to hiragana and plain romaji', () => {
  assert.deepEqual(reading('シュウチン'),{kana:'しゅうちん',romaji:'shuuchin'})
  assert.deepEqual(reading('-こ.む'),{kana:'こむ',romaji:'komu'})
  assert.deepEqual(reading('ガッコウ'),{kana:'がっこう',romaji:'gakkou'})
})

test('search covers alternate readings, Thai glosses, script variants and JLPT', () => {
  const cat = makeEntry({kanji:'猫',kun:['ねこ'],on:['ビョウ'],level:3, meanings:['cat']},'แมว')
  for(const q of ['猫','แมว',' Neko ','びょう','ビョウ','byou']) {
    assert.deepEqual(filterCards([cat],3,q),[cat])
  }
  assert.deepEqual(filterCards([cat],2,''),[])
  assert.deepEqual(filterCards([cat],0,'แมว'),[cat])
})

test('prefer common readings matching the short Thai gloss, never an unrelated unit or archaic sense', () => {
  const data = JSON.parse(readFileSync('src/data/kanji.json','utf8'))
  const thai = JSON.parse(readFileSync('src/data/thai.json','utf8'))
  const expected = {歯:'は', 粉:'こな', 志:'こころざし', 権:'けん', 僕:'ぼく',
    局:'きょく', 師:'し', 両:'りょう', 猫:'ねこ', 床:'ゆか', 桜:'さくら', 絵:'え', 形:'かたち'}
  for (const [k,kana] of Object.entries(expected)) {
    const c = data.find(c=>c.kanji===k)
    assert.equal(makeEntry(c,thai[k]).primary.kana,kana,k+thai[k])
  }
  const work = makeEntry(data.find(c=>c.kanji==='働'),'ทำงาน')
  assert.equal(work.primary.kana,'はたらく')
  assert.equal(work.okuri,'く')
})
