import { useState, useEffect } from 'react'
import { DEFAULT_MIX, dayKey, isValidMix, makeEntry, newSet, normalizeMix, withDay } from './study.js'
import raw from './data/kanji.json'
import thai from './data/thai.json'
import words from './data/words.json'

const generated = import.meta.glob('./data/gemini.json', {eager:true, import:'default'})
const gemini = generated['./data/gemini.json'] ?? {}
const pool = words.map(({ kanji, level }) => ({ kanji, level }))
const characters = Object.fromEntries(raw.map(c => [
  c.kanji, makeEntry(c, thai[c.kanji] || c.meanings[0])
]))
export const entries = {...characters}
const byCharacter = new Map(raw.map(c=>[c.kanji,c]))
for (const word of words) {
  const k = word.kanji
  const base = byCharacter.get(k) ?? {on:[],kun:[]}
  const card = makeEntry({...base,...word},gemini[k] || word.thai)
  if (k.length>1) card.parts = [...k].map(char=>characters[char])
  entries[k] = card
}
export const translatedCount = pool.filter(w => gemini[w.kanji]).length
export const vocabularyCount = pool.length

const STORAGE_KEY = 'kanji-day.notebook.v1'
const defaults = {
  bookmarks: [],
  days: {},
  prefs: { kana: true, romaji: true, thai: true, list: false, mix: DEFAULT_MIX }
}

function normalizeBook(saved) {
  const source = saved && typeof saved === 'object' ? saved : defaults
  const prefs = source.prefs && typeof source.prefs === 'object' && !Array.isArray(source.prefs)
    ? source.prefs
    : {}
  // Keep the previously generated decks and remove the old study marks.
  const days = Object.fromEntries(Object.entries(source.days ?? {}).map(([date, {learned, ...deck}]) =>
    [date, deck]
  ))
  return {
    ...defaults,
    ...source,
    bookmarks: Array.isArray(source.bookmarks) ? source.bookmarks : [],
    prefs: { ...defaults.prefs, ...prefs, mix: normalizeMix(prefs.mix) },
    days
  }
}

function readStored(today) {
  const raw = localStorage.getItem(STORAGE_KEY)
  const saved = raw ? JSON.parse(raw) : defaults
  const hadLearned = Object.values(saved?.days ?? {}).some(deck => deck && 'learned' in deck)
  const current = normalizeBook(saved)
  const book = withDay(current, today, pool, current.prefs.mix)
  return {
    book,
    changed: !raw || hadLearned || !isValidMix(saved?.prefs?.mix) || book !== current
  }
}

function openNotebook() {
  const today = dayKey()
  try {
    const {book, changed} = readStored(today)
    if (changed) localStorage.setItem(STORAGE_KEY, JSON.stringify(book))
    return { today, book, temporary:false }
  } catch {
    return { today, book:withDay(defaults, today, pool, defaults.prefs.mix), temporary:true }
  }
}

function withStorageLock(work) {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(STORAGE_KEY, work)
  }
  return Promise.resolve().then(work)
}

export function useNotebook() {
  const [notebook, setNotebook] = useState(openNotebook)
  const {today, temporary} = notebook

  function mutate(update) {
    if (temporary) {
      setNotebook(current => {
        const date = dayKey()
        const base = withDay(current.book, date, pool, current.book.prefs.mix)
        return {...current, today:date, book:update(base, date)}
      })
      return
    }
    void withStorageLock(() => {
      const date = dayKey()
      try {
        const {book: base} = readStored(date)
        const next = update(base, date)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
        setNotebook({today:date, book:next, temporary:false})
      } catch {
        setNotebook(current => {
          const base = withDay(current.book, date, pool, current.book.prefs.mix)
          return {today:date, book:update(base, date), temporary:true}
        })
      }
    })
  }

  useEffect(() => {
    function checkDay() {
      if (document.hidden) return
      const date = dayKey()
      if (date !== today) mutate((b, currentDate) => withDay(b, currentDate, pool, b.prefs.mix))
    }
    function sync(event) {
      if (event.key !== STORAGE_KEY || !event.newValue || temporary) return
      try {
        const date = dayKey()
        const raw = localStorage.getItem(STORAGE_KEY) ?? event.newValue
        const current = normalizeBook(JSON.parse(raw))
        const book = withDay(current, date, pool, current.prefs.mix)
        setNotebook({today:date, book, temporary:false})
      } catch {
        // Ignore invalid storage data from outside updates.
      }
    }
    const interval = setInterval(checkDay, 15000)
    window.addEventListener('focus', checkDay)
    document.addEventListener('visibilitychange', checkDay)
    window.addEventListener('storage', sync)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus',checkDay)
      document.removeEventListener('visibilitychange',checkDay)
      window.removeEventListener('storage',sync)
    }
  }, [today,temporary])

  const toggleBookmark = k => mutate(b => ({...b, bookmarks:b.bookmarks.includes(k)
    ? b.bookmarks.filter(item => item !== k) : [k,...b.bookmarks]}))
  const togglePref = name => mutate(b => ({...b, prefs:{...b.prefs, [name]:!b.prefs[name]}}))
  const changeSet = action => mutate((b, date) => newSet(b, date, pool, action, b.prefs.mix))
  const saveMix = (nextMix, applyNow = false) => {
    const clean = normalizeMix(nextMix)
    mutate((b, date) => {
      const updated = { ...b, prefs: { ...b.prefs, mix: clean } }
      return applyNow ? newSet(updated, date, pool, 'reroll', clean) : updated
    })
  }
  return {...notebook, toggleBookmark, togglePref, changeSet, saveMix}
}

export function dateLabel(day) {
  return new Date(day + 'T12:00:00').toLocaleDateString('th-TH', {
    weekday:'long', year:'numeric', month:'long', day:'numeric'
  })
}

