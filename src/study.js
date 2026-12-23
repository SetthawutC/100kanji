import { toHiragana, toRomaji } from 'wanakana'
import preferred from './data/preferred.json' with { type: 'json' }

export const DAILY_MIX = [25,50,25]

export function dayKey(date = new Date()) {
  const two = n => String(n).padStart(2,'0')
  return [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-')
}

function randomIndex(size) {
  const value = new Uint32Array(1)
  const limit = 2 ** 32 - (2 ** 32 % size)
  do crypto.getRandomValues(value)
  while (value[0] >= limit)
  return value[0] % size
}

// Partial Fisher-Yates sampling without replacement. Each call owns its array.
function sample(items, count) {
  if (items.length < count) throw new Error('Insufficient vocabulary for the daily mix')
  for (let i = 0; i < count; i++) {
    const j = i + randomIndex(items.length - i)
    const tmp = items[i]
    items[i] = items[j]
    items[j] = tmp
  }
  return items.slice(0,count)
}

export function decksForDay(day) {
  const {archive = [], ...current} = day
  return [...archive, current]
}

function drawSet(state, pool) {
  const history = Object.values(state.days ?? {})
    .flatMap(decksForDay)
    .filter(deck => deck.reviews)
    .sort((a,b) => (a.order ?? 0) - (b.order ?? 0))
  const last = history.at(-1)
  const yesterday = new Set(last?.cards)
  const recent = new Set(history.slice(-21).flatMap(d=>d.cards))
  const seen = new Set(last ? state.seen : [])
  const reviews = []
  const fresh = []
  // Alternate the odd review between lengths 1 and 3. With 700/1400/700
  // words the first 31 sets use the entire pool exactly once as new words.
  const priorSingles = last?.reviews.filter(k=>k.length===1).length
  const singles = priorSingles ? 5 - priorSingles : 2 + randomIndex(2)
  const reviewMix = last ? [singles,5,5-singles] : [0,0,0]
  for (const [i,total] of DAILY_MIX.entries()) {
    const length = i+1
    const group = pool.filter(k=>k.length===length)
    const reviewCount = reviewMix[i]
    const candidates = group.filter(k=>yesterday.has(k) && !last.reviews.includes(k))
    reviews.push(...sample(candidates,reviewCount))
    const quota = total - reviewCount
    const unused = group.filter(k=>!seen.has(k) && !recent.has(k))
    const picked = sample(unused,Math.min(quota,unused.length))
    if (picked.length < quota) {
      // Start a new cycle only after the last available word of this length.
      for (const k of group) seen.delete(k)
      const eligible = group.filter(k=>!yesterday.has(k) && !picked.includes(k))
      const older = eligible.filter(k=>!recent.has(k))
      const remainder = quota - picked.length
      const refill = sample(older.length>=remainder ? older : eligible,remainder)
      fresh.push(...refill)
      refill.forEach(k=>seen.add(k))
    } else {
      picked.forEach(k=>seen.add(k))
    }
    fresh.push(...picked)
  }
  const cards = sample([...fresh,...reviews],fresh.length+reviews.length)
  const order = (last?.order ?? 0) + 1
  return {seen:[...seen], deck:{cards,reviews,order}}
}

export function withDay(state, day, pool) {
  if (state.days?.[day]?.reviews) return state
  const {seen, deck} = drawSet(state,pool)
  return {...state, seen, days:{...state.days,[day]:{...deck, number:1}}}
}

export function newSet(state, day, pool, action) {
  const current = state.days?.[day]
  if (!current?.reviews) return withDay(state,day,pool)

  const {archive = [], ...previous} = current
  const number = previous.number ?? 1
  const replaced = action === 'reroll'
  const {seen, deck} = drawSet(state,pool)
  const daySets = {
    ...deck,
    number: replaced ? number : number + 1,
    archive: [...archive, {...previous, number, replaced}]
  }
  return {...state, seen, days:{...state.days,[day]:daySets}}
}

export function reading(raw) {
  const kana = toHiragana(raw.replace(/[.\-]/g, ''))
  return {kana, romaji: toRomaji(kana)}
}

// KanjiAPI lists dictionary variants, including old measures and uncommon senses.
// Only select a preferred reading if it exists in the current source entry.
const preferOn = new Set('丁丙丹件伊候僕允党兵典冊剤剰功単吉呂哲団園塁塑士壮壱奈妙婦媒嬢孟宗寂対尺尿局属屯峡州希師席帳帽幕幣庁庫弁径徒復性恒房操政敏斎旺是晟更朱朴条枢某案械棋楼槽標権機檀欄武法渓湾炉然犠玄環瓶由甲略異盲瞭禅稚稜稿穣笙算線緯縁缶羅翠聖胡脈脳腸臓荘蛮術覇訳詩財貨賓軍轄釈鉱銃銅陶陸階零霊項頌領齢両')

export function makeEntry(card, thai) {
  const on = card.on.map(reading)
  const kun = card.kun.map(reading)
  const useKun = kun[0] && !/[.\-]/.test(card.kun[0]) && !preferOn.has(card.kanji)
  const primary = card.kana ? reading(card.kana) : [...kun, ...on].find(r => r.kana === preferred[card.kanji])
    ?? (useKun ? kun[0] : on[0] ?? kun[0])
  const okuri = card.kun[kun.indexOf(primary)]?.split('.')[1]?.replace(/-/g, '') || ''
  const search = [
    card.kanji, thai, ...card.meanings, ...card.on, primary.kana, primary.romaji,
    ...[...on, ...kun].flatMap(r => [r.kana, r.romaji])
  ].join(' ').toLowerCase()
  return {...card, on, kun, primary, okuri, thai, search}
}

export function filterCards(cards, level, query) {
  const term = query.trim().toLowerCase()
  return cards.filter(c => (!level || c.level === level) && c.search.includes(term))
}
