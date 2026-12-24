import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dayKey, withDay, newSet, decksForDay, reading, makeEntry, filterCards, DEFAULT_MIX, DAILY_MIX, isValidMix, normalizeMix } from '../src/study.js'

const words = JSON.parse(readFileSync('src/data/words.json','utf8'))
const pool = words.map(({kanji, level}) => ({kanji, level}))
const levelByKanji = new Map(pool.map(w => [w.kanji, w.level]))
const countLevels = cards => [4,3,2,1].map(level => cards.filter(k => levelByKanji.get(k) === level).length)
const countLengths = cards => [1,2,3].map(n => cards.filter(k => k.length === n).length)

test('a local calendar day stays stable across visits, including after a skipped date', () => {
  assert.equal(dayKey(new Date(2026,11,31,23,59)), '2026-12-31')
  assert.equal(dayKey(new Date(2027,0,1,0,0)), '2027-01-01')
  const a = withDay({},'2026-12-31',pool)
  const b = withDay(a,'2027-01-02',pool)
  assert.equal(Object.keys(b.days).length,2)
  assert.deepEqual(withDay(b,'2026-12-31',pool).days['2026-12-31'],a.days['2026-12-31'])
  assert.notDeepEqual(a.days['2026-12-31'].cards,pool.slice(0,100).map(w=>w.kanji))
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
  assert.equal(new Set([...decks[0].cards, ...decks[1].cards]).size, 190)
  assert.equal(new Set([...decks[1].cards, ...decks[2].cards]).size, 190)
  assert.ok(new Set(decks.flatMap(deck => deck.cards)).size >= 270)
  assert.equal(withDay(advanced, today, pool), advanced)
  const tomorrow = withDay(advanced, '2026-12-24', pool)
  const daily = tomorrow.days['2026-12-24']
  assert.equal(daily.number, 1)
  assert.equal(daily.cards.filter(word => decks[2].cards.includes(word)).length, 10)
  assert.equal(new Set([...decks[2].cards, ...daily.cards]).size, 190)
  assert.ok(new Set([...decks.flatMap(deck => deck.cards), ...daily.cards]).size >= 350)
})

test('many manual draws share the same 25/50/25 mix and 15/30/35/20 JLPT weighting with zero spillover across cycle boundaries', () => {
  const today = '2026-12-23'
  let state = withDay({}, today, pool)
  const first = state.days[today]
  assert.deepEqual(countLengths(first.cards), [25,50,25])
  assert.deepEqual(countLevels(first.cards), [15,30,35,20])
  const all = new Set(first.cards)
  const recent = [first.cards]
  let previousReviews = new Set(first.reviews)
  for (let i=1; i<100; i++) {
    state = newSet(state, today, pool, i%2 ? 'next' : 'reroll')
    const {cards, reviews} = state.days[today]
    assert.equal(cards.length, 100)
    assert.equal(new Set(cards).size, 100)
    assert.deepEqual(countLengths(cards), [25,50,25])
    assert.deepEqual(countLevels(cards), [15,30,35,20])
    assert.equal(reviews.length, 10)
    assert.ok(reviews.every(word => recent.at(-1).includes(word)))
    assert.ok(reviews.every(word => !previousReviews.has(word)))
    assert.deepEqual(new Set(cards.filter(word=>recent.at(-1).includes(word))),new Set(reviews))
    if (i === 1) {
      assert.equal(cards.filter(word => all.has(word)).length, 10)
    }
    cards.forEach(word=>all.add(word))
    recent.push(cards)
    if (recent.length>21) recent.shift()
    previousReviews = new Set(reviews)
  }
  assert.ok(all.size > 3000)
  assert.equal(decksForDay(state.days[today]).length,100)
})

test('100 distinct words in a shuffled 25/50/25 length and 15/30/35/20 JLPT mix with exactly 10 reviews across cycle boundaries', () => {
  // Representative synthetic 4x3 subset (110 words per cell = 1,320 words) proves full-pool exhaustion quickly.
  const subPool = []
  const subLevels = new Map()
  let code = 0x4e00
  for (const lv of [4,3,2,1]) {
    for (const len of [1,2,3]) {
      for (let i = 0; i < 110; i++) {
        const kanji = String.fromCodePoint(code++).repeat(len)
        subPool.push({ kanji, level: lv })
        subLevels.set(kanji, lv)
      }
    }
  }
  const subCountLevels = cards => [4,3,2,1].map(lv => cards.filter(k => subLevels.get(k) === lv).length)
  let state = {}
  const seen = new Set()
  let previous = []
  let previousReviews = new Set()
  const recent = []
  for (let day = 1; day <= 60; day++) {
    state = withDay(state, String(day), subPool)
    const {cards,reviews} = state.days[day]
    assert.equal(cards.length,100)
    assert.equal(new Set(cards).size,100)
    assert.deepEqual(countLengths(cards),[25,50,25])
    assert.deepEqual(subCountLevels(cards),[15,30,35,20])
    assert.ok(cards.every(k=>subLevels.has(k)))
    assert.ok(new Set(cards.slice(0,25).map(k=>k.length)).size>1)
    const repeated = cards.filter(k=>previous.includes(k))
    assert.equal(repeated.length,day===1?0:10)
    assert.deepEqual(new Set(reviews),new Set(repeated))
    assert.ok(reviews.every(k=>!previousReviews.has(k)))
    const lastThreeWeeks = new Set(recent.flat())
    if (day>1 && day<=5) {
      assert.equal(cards.filter(k=>seen.has(k)).length,10)
      assert.equal(cards.filter(k=>lastThreeWeeks.has(k)).length,10)
    }
    recent.push(cards)
    if (recent.length>21) recent.shift()
    cards.forEach(k=>seen.add(k))
    previous = cards
    previousReviews = new Set(reviews)
  }
  assert.equal(seen.size,subPool.length)
})

test('DEFAULT_MIX, DAILY_MIX, isValidMix, and normalizeMix validate and fall back cleanly', () => {
  assert.deepEqual(DEFAULT_MIX, { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] })
  assert.deepEqual(DAILY_MIX, DEFAULT_MIX.lengths)
  const valid = { levels: { 4: 20, 3: 40, 2: 30, 1: 10 }, lengths: [40, 40, 20] }
  assert.equal(isValidMix(valid), true)
  const normalized = normalizeMix(valid)
  assert.deepEqual(normalized, valid)
  assert.notEqual(normalized, valid)
  normalized.levels[4] = 0
  normalized.lengths[0] = 0
  assert.deepEqual(valid, { levels: { 4: 20, 3: 40, 2: 30, 1: 10 }, lengths: [40, 40, 20] })

  const invalidCases = [
    undefined,
    null,
    'invalid',
    42,
    {},
    { levels: { 3: 35, 2: 35, 1: 30 }, lengths: [25, 50, 25] }, // legacy 3-level mix without N4
    { levels: { 4: 50, 3: 50, 2: 0 }, lengths: [25, 50, 25] },
    { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [50, 50] },
    { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 25, 25, 25] },
    { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: { 0: 25, 1: 50, 2: 25 } },
    { levels: { 4: 110, 3: -10, 2: 0, 1: 0 }, lengths: [25, 50, 25] },
    { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [50, 60, -10] },
    { levels: { 4: 25.5, 3: 24.5, 2: 25, 1: 25 }, lengths: [25, 50, 25] },
    { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25.5, 49.5, 25] },
    { levels: { 4: 20, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] },
    { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 20] },
    { levels: { 4: NaN, 3: 50, 2: 50, 1: 0 }, lengths: [25, 50, 25] },
    { levels: { 4: '15', 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] },
  ]
  for (const bad of invalidCases) {
    assert.equal(isValidMix(bad), false, JSON.stringify(bad))
    const fallback = normalizeMix(bad)
    assert.deepEqual(fallback, DEFAULT_MIX, JSON.stringify(bad))
    fallback.levels[4] = 99
    assert.equal(DEFAULT_MIX.levels[4], 15)
  }
})

test('custom 2D mix keeps exact level and length totals with 10 reviews across draws', () => {
  const custom = { levels: { 4: 20, 3: 40, 2: 30, 1: 10 }, lengths: [40, 40, 20] }
  let state = {}
  let previous = []
  let previousReviews = new Set()
  for (let day = 1; day <= 10; day++) {
    state = withDay(state, String(day), pool, custom)
    const { cards, reviews } = state.days[day]
    assert.equal(cards.length, 100)
    assert.equal(new Set(cards).size, 100)
    assert.deepEqual(countLevels(cards), [20, 40, 30, 10])
    assert.deepEqual(countLengths(cards), [40, 40, 20])
    assert.equal(reviews.length, day === 1 ? 0 : 10)
    assert.ok(reviews.every(k => previous.includes(k)))
    assert.ok(reviews.every(k => !previousReviews.has(k)))
    previous = cards
    previousReviews = new Set(reviews)
  }
})

test('extreme narrow mixes spill gracefully within the same JLPT level while keeping 100 unique words, 10 reviews, and zero unbadged yesterday repeats', () => {
  const cases = [
    { name: 'N4 3-kanji', mix: { levels: { 4: 100, 3: 0, 2: 0, 1: 0 }, lengths: [0, 0, 100] }, expectedLevels: [100, 0, 0, 0] },
    { name: 'N3 3-kanji', mix: { levels: { 4: 0, 3: 100, 2: 0, 1: 0 }, lengths: [0, 0, 100] }, expectedLevels: [0, 100, 0, 0] },
    { name: 'N2 1-kanji', mix: { levels: { 4: 0, 3: 0, 2: 100, 1: 0 }, lengths: [100, 0, 0] }, expectedLevels: [0, 0, 100, 0] },
    { name: 'N1 3-kanji', mix: { levels: { 4: 0, 3: 0, 2: 0, 1: 100 }, lengths: [0, 0, 100] }, expectedLevels: [0, 0, 0, 100] }
  ]
  for (const { name, mix, expectedLevels } of cases) {
    let state = {}
    let previous = []
    let previousReviews = new Set()
    for (let day = 1; day <= 20; day++) {
      state = withDay(state, String(day), pool, mix)
      const { cards, reviews } = state.days[day]
      assert.equal(cards.length, 100, `${name} day ${day}`)
      assert.equal(new Set(cards).size, 100, `${name} day ${day}`)
      assert.deepEqual(countLevels(cards), expectedLevels, `${name} day ${day}`)
      assert.equal(reviews.length, day === 1 ? 0 : 10, `${name} day ${day} reviews`)
      assert.ok(reviews.every(k => previous.includes(k)), `${name} day ${day} reviews from yesterday`)
      assert.ok(reviews.every(k => !previousReviews.has(k)), `${name} day ${day} no consecutive reviews`)
      const repeated = cards.filter(k => previous.includes(k))
      assert.deepEqual(new Set(repeated), new Set(reviews), `${name} day ${day} zero unbadged yesterday repeats`)
      previous = cards
      previousReviews = new Set(reviews)
    }
  }
})

test('legacy history containing removed words (N5 or non-JLPT) does not break next day draws or review selection', () => {
  const legacyState = {
    seen: ['会社', '副官', '歴史', '運転'],
    days: {
      '2026-12-23': {
        cards: ['会社', '副官', '公使', '死力', ...pool.slice(0, 96).map(w => w.kanji)],
        reviews: ['会社', '副官'],
        order: 1,
        number: 1
      }
    }
  }
  const next = withDay(legacyState, '2026-12-24', pool)
  const deck = next.days['2026-12-24']
  assert.equal(deck.cards.length, 100)
  assert.equal(new Set(deck.cards).size, 100)
  assert.ok(deck.cards.every(k => levelByKanji.has(k)))
  assert.ok(deck.reviews.every(k => levelByKanji.has(k)))
})

test('disjoint mix switch drops reviews on transition and restores 10 reviews on the next draw', () => {
  const onlyN1 = { levels: { 4: 0, 3: 0, 2: 0, 1: 100 }, lengths: [25, 50, 25] }
  const onlyN4 = { levels: { 4: 100, 3: 0, 2: 0, 1: 0 }, lengths: [25, 50, 25] }
  const s1 = withDay({}, '2026-12-23', pool, onlyN1)
  const d1 = s1.days['2026-12-23']
  assert.equal(d1.reviews.length, 0)
  assert.deepEqual(countLevels(d1.cards), [0, 0, 0, 100])
  assert.deepEqual(countLengths(d1.cards), [25, 50, 25])

  const s2 = newSet(s1, '2026-12-23', pool, 'next', onlyN4)
  const d2 = s2.days['2026-12-23']
  assert.equal(d2.reviews.length, 0)
  assert.equal(new Set(d2.cards).size, 100)
  assert.deepEqual(countLevels(d2.cards), [100, 0, 0, 0])
  assert.equal(d2.cards.filter(k => d1.cards.includes(k)).length, 0)

  const s3 = withDay(s2, '2026-12-24', pool, onlyN4)
  const d3 = s3.days['2026-12-24']
  assert.equal(d3.reviews.length, 10)
  assert.equal(new Set(d3.cards).size, 100)
  assert.deepEqual(countLevels(d3.cards), [100, 0, 0, 0])
  assert.ok(d3.reviews.every(k => d2.cards.includes(k)))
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

test('single-kanji words with both on and kun readings display up to two paired readings', () => {
  const byChar = new Map(JSON.parse(readFileSync('src/data/kanji.json','utf8')).map(c=>[c.kanji,c]))
  const words = JSON.parse(readFileSync('src/data/words.json','utf8'))
  const entryFor = k => {
    const w = words.find(item => item.kanji === k)
    return makeEntry({...(byChar.get(k) ?? {on:[],kun:[]}), ...w}, w.thai)
  }
  assert.deepEqual(entryFor('力').readings.map(r=>r.romaji), ['chikara', 'ryoku'])
  assert.deepEqual(entryFor('米').readings.map(r=>r.romaji), ['kome', 'bei'])
  assert.deepEqual(entryFor('乙').readings.map(r=>r.romaji), ['otsu', 'kinoto'])
  assert.deepEqual(entryFor('部').readings.map(r=>r.romaji), ['bu'])
  assert.deepEqual(entryFor('峠').readings.map(r=>r.romaji), ['touge'])
  assert.deepEqual(entryFor('運転').readings.map(r=>r.romaji), ['unten'])
  assert.deepEqual(entryFor('配偶者').readings.map(r=>r.romaji), ['haiguusha'])
  for (const w of words) {
    const e = makeEntry({...(byChar.get(w.kanji) ?? {on:[],kun:[]}), ...w}, w.thai)
    assert.ok(e.readings.length >= 1 && e.readings.length <= 2, w.kanji)
    if (w.kanji.length > 1) assert.equal(e.readings.length, 1, w.kanji)
  }
})
