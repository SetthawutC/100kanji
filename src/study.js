import { toHiragana, toRomaji } from 'wanakana'
import preferred from './data/preferred.json' with { type: 'json' }

export const DEFAULT_MIX = { levels: { 4: 15, 3: 30, 2: 35, 1: 20 }, lengths: [25, 50, 25] }
export const DAILY_MIX = DEFAULT_MIX.lengths

const LEVELS = [4, 3, 2, 1]
const isPercent = value => Number.isInteger(value) && value >= 0

export function isValidMix(mix) {
  if (!mix || typeof mix !== 'object') return false
  const { levels, lengths } = mix
  if (!levels || typeof levels !== 'object' || Array.isArray(levels)) return false
  if (!Array.isArray(lengths) || lengths.length !== 3) return false
  const levelValues = LEVELS.map(level => levels[level])
  if (!levelValues.every(isPercent) || ![0, 1, 2].every(i => isPercent(lengths[i]))) return false
  return levelValues.reduce((sum, n) => sum + n, 0) === 100
    && lengths.reduce((sum, n) => sum + n, 0) === 100
}

export function normalizeMix(mix) {
  const source = isValidMix(mix) ? mix : DEFAULT_MIX
  return {
    levels: {
      4: source.levels[4] || 0,
      3: source.levels[3] || 0,
      2: source.levels[2] || 0,
      1: source.levels[1] || 0
    },
    lengths: source.lengths.map(n => n || 0)
  }
}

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

function allocateGrid(levels, lengths) {
  const L = LEVELS.map(level => levels[level])
  const C = lengths
  const rows = LEVELS.length
  const grid = Array.from({ length: rows }, () => [0, 0, 0])
  const rem = Array.from({ length: rows }, () => [0, 0, 0])
  const r = [...L]
  const c = [...C]
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < 3; j++) {
      const product = L[i] * C[j]
      rem[i][j] = product % 100
      const base = (product - rem[i][j]) / 100
      grid[i][j] = base
      r[i] -= base
      c[j] -= base
    }
  }
  while (r.some(v => v > 0) || c.some(v => v > 0)) {
    let best = -1
    let tied = []
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < 3; j++) {
        if (r[i] > 0 && c[j] > 0) {
          if (rem[i][j] > best) {
            best = rem[i][j]
            tied = [[i, j]]
          } else if (rem[i][j] === best) {
            tied.push([i, j])
          }
        }
      }
    }
    const [i, j] = tied[randomIndex(tied.length)]
    grid[i][j]++
    r[i]--
    c[j]--
  }
  return grid
}

function clampGridToCapacity(grid, buckets) {
  const rows = grid.length
  const eff = grid.map((row, i) => row.map((v, j) => Math.min(v, buckets[i][j].length)))
  let crossRowShortfall = 0
  for (let i = 0; i < rows; i++) {
    let shortfall = grid[i].reduce((s, v) => s + v, 0) - eff[i].reduce((s, v) => s + v, 0)
    while (shortfall > 0) {
      let bestJ = -1
      let bestCap = 0
      for (let j = 0; j < 3; j++) {
        const cap = buckets[i][j].length - eff[i][j]
        if (cap > bestCap) {
          bestCap = cap
          bestJ = j
        }
      }
      if (bestJ < 0) {
        crossRowShortfall += shortfall
        break
      }
      eff[i][bestJ]++
      shortfall--
    }
  }
  while (crossRowShortfall > 0) {
    let bestCell = null
    let bestCap = 0
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < 3; j++) {
        const cap = buckets[i][j].length - eff[i][j]
        if (cap > bestCap) {
          bestCap = cap
          bestCell = [i, j]
        }
      }
    }
    if (!bestCell) throw new Error('Insufficient vocabulary for the daily mix')
    eff[bestCell[0]][bestCell[1]]++
    crossRowShortfall--
  }
  return eff
}

function drawSet(state, pool, mix = DEFAULT_MIX) {
  const activeMix = normalizeMix(mix)
  const rows = LEVELS.length
  const rawGrid = allocateGrid(activeMix.levels, activeMix.lengths)
  const buckets = Array.from({ length: rows }, () => [[], [], []])
  const cellOf = new Map()
  for (const word of pool) {
    const i = LEVELS.indexOf(word.level)
    const j = word.kanji.length - 1
    if (i < 0 || j < 0 || j > 2) continue
    buckets[i][j].push(word.kanji)
    cellOf.set(word.kanji, [i, j])
  }
  const grid = clampGridToCapacity(rawGrid, buckets)

  const history = Object.values(state.days ?? {})
    .flatMap(decksForDay)
    .filter(deck => deck.reviews)
    .sort((a,b) => (a.order ?? 0) - (b.order ?? 0))
  const last = history.at(-1)
  const yesterday = new Set(last?.cards)
  const recent = new Set(history.slice(-21).flatMap(d=>d.cards))
  const seen = new Set(last ? state.seen : [])

  const revCount = Array.from({ length: rows }, () => [0, 0, 0])
  const reviews = []
  if (last) {
    const lastReviews = new Set(last.reviews)
    const cand = Array.from({ length: rows }, () => [[], [], []])
    const yesterdayInCell = Array.from({ length: rows }, () => [0, 0, 0])
    for (const k of yesterday) {
      const cell = cellOf.get(k)
      if (!cell) continue
      yesterdayInCell[cell[0]][cell[1]]++
      if (lastReviews.has(k)) continue
      cand[cell[0]][cell[1]].push(k)
    }
    let slotsLeft = 10
    // Reserve review slots for tight cells whose non-yesterday pool is smaller than grid[i][j],
    // preserving exact 2D counts without unbadged yesterday repeats.
    for (let i = 0; i < rows && slotsLeft > 0; i++) {
      for (let j = 0; j < 3 && slotsLeft > 0; j++) {
        const nonYesterday = buckets[i][j].length - yesterdayInCell[i][j]
        const deficit = grid[i][j] - nonYesterday
        if (deficit > 0) {
          const cap = Math.min(deficit, cand[i][j].length, grid[i][j], slotsLeft)
          revCount[i][j] += cap
          slotsLeft -= cap
        }
      }
    }
    for (let slot = 0; slot < slotsLeft; slot++) {
      const eligible = []
      let totalWeight = 0
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < 3; j++) {
          if (revCount[i][j] < Math.min(cand[i][j].length, grid[i][j])) {
            const weight = grid[i][j] - revCount[i][j]
            eligible.push([i, j, weight])
            totalWeight += weight
          }
        }
      }
      if (!totalWeight) break
      let pick = randomIndex(totalWeight)
      for (const [i, j, weight] of eligible) {
        if (pick < weight) {
          revCount[i][j]++
          break
        }
        pick -= weight
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < 3; j++) {
        if (revCount[i][j] > 0) {
          reviews.push(...sample(cand[i][j], revCount[i][j]))
        }
      }
    }
  }

  const used = new Set(reviews)
  const fresh = []
  const pickFromGroup = (group, need, allowYesterday) => {
    const picked = []
    const take = candidates => {
      const rem = need - picked.length
      if (rem <= 0 || !candidates.length) return
      picked.push(...sample(candidates, Math.min(rem, candidates.length)))
    }
    const chosen = () => new Set([...used, ...picked])
    take(group.filter(k => !used.has(k) && !seen.has(k) && !recent.has(k) && !yesterday.has(k)))
    if (picked.length < need) {
      for (const k of group) seen.delete(k)
      const c = chosen()
      take(group.filter(k => !c.has(k) && !yesterday.has(k) && !recent.has(k)))
    }
    if (picked.length < need) {
      const c = chosen()
      take(group.filter(k => !c.has(k) && !yesterday.has(k)))
    }
    if (allowYesterday && picked.length < need) {
      const c = chosen()
      take(group.filter(k => !c.has(k)))
    }
    for (const k of picked) {
      seen.add(k)
      used.add(k)
      fresh.push(k)
    }
    return picked.length
  }

  const rowShortfall = Array(rows).fill(0)
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < 3; j++) {
      const quota = grid[i][j] - revCount[i][j]
      if (quota <= 0) continue
      const got = pickFromGroup(buckets[i][j], quota, false)
      rowShortfall[i] += quota - got
    }
  }
  for (let i = 0; i < rows; i++) {
    if (rowShortfall[i] <= 0) continue
    const rowPool = [...buckets[i][0], ...buckets[i][1], ...buckets[i][2]]
    rowShortfall[i] -= pickFromGroup(rowPool, rowShortfall[i], false)
    if (rowShortfall[i] > 0) {
      rowShortfall[i] -= pickFromGroup(rowPool, rowShortfall[i], true)
    }
  }
  const totalShortfall = rowShortfall.reduce((s, v) => s + v, 0)
  if (totalShortfall > 0) {
    const allPool = buckets.flat(2)
    const filled = pickFromGroup(allPool, totalShortfall, true)
    if (filled < totalShortfall) {
      throw new Error('Insufficient vocabulary for the daily mix')
    }
  }

  const cards = sample([...fresh, ...reviews], 100)
  const order = (last?.order ?? 0) + 1
  return { seen: [...seen], deck: { cards, reviews, order } }
}

export function withDay(state, day, pool, mix = DEFAULT_MIX) {
  if (state.days?.[day]?.reviews) return state
  const {seen, deck} = drawSet(state,pool,mix)
  return {...state, seen, days:{...state.days,[day]:{...deck, number:1}}}
}

export function newSet(state, day, pool, action, mix = DEFAULT_MIX) {
  const current = state.days?.[day]
  if (!current?.reviews) return withDay(state,day,pool,mix)

  const {archive = [], ...previous} = current
  const number = previous.number ?? 1
  const replaced = action === 'reroll'
  const {seen, deck} = drawSet(state,pool,mix)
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

function cardReadings(kanji, primary, on, kun, rawKun) {
  if (kanji.length !== 1) return [primary]
  const standaloneKun = kun.filter((_, i) => !rawKun[i].includes('-'))
  const isOn = on.some(r => r.kana === primary.kana)
  const isKun = standaloneKun.some(r => r.kana === primary.kana)
  let secondary = null
  if (isKun && !isOn) secondary = on.find(r => r.kana !== primary.kana)
  else if (isOn && !isKun) secondary = standaloneKun.find(r => r.kana !== primary.kana)
  else if (isOn && isKun) secondary = on.find(r => r.kana !== primary.kana) ?? standaloneKun.find(r => r.kana !== primary.kana)
  else if (on.length && standaloneKun.length) secondary = on.find(r => r.kana !== primary.kana)
  return secondary ? [primary, secondary] : [primary]
}

export function makeEntry(card, thai) {
  const on = card.on.map(reading)
  const kun = card.kun.map(reading)
  const useKun = kun[0] && !/[.\-]/.test(card.kun[0]) && !preferOn.has(card.kanji)
  const primary = card.kana ? reading(card.kana) : [...kun, ...on].find(r => r.kana === preferred[card.kanji])
    ?? (useKun ? kun[0] : on[0] ?? kun[0])
  const readings = cardReadings(card.kanji, primary, on, kun, card.kun)
  const okuri = card.kun[kun.indexOf(primary)]?.split('.')[1]?.replace(/-/g, '') || ''
  const search = [
    card.kanji, thai, ...card.meanings, ...card.on, primary.kana, primary.romaji,
    ...[...on, ...kun].flatMap(r => [r.kana, r.romaji])
  ].join(' ').toLowerCase()
  return {...card, on, kun, primary, readings, okuri, thai, search}
}

export function filterCards(cards, level, query) {
  const term = query.trim().toLowerCase()
  return cards.filter(c => (!level || c.level === level) && c.search.includes(term))
}
