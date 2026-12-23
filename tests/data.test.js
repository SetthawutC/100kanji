import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const readData = file => JSON.parse(readFileSync('src/data/' + file, 'utf8'))

test('every vocabulary word has a verified reading, Thai translation and only eligible constituent kanji', () => {
  const words = readData('words.json')
  const levels = new Map(readData('kanji.json').map(c=>[c.kanji,c.level]))
  const byWord = new Map(words.map(w=>[w.kanji,w]))
  assert.equal(words.length,byWord.size)
  for (const {kanji,level,kana,thai,meanings} of words) {
    assert.match(kanji,/^\p{Script=Han}{1,3}$/u)
    assert.equal(level,Math.min(...[...kanji].map(k=>levels.get(k))))
    assert.match(kana,/^[ぁ-ゖー]+$/u,kanji)
    assert.match(thai,/[ก-ฮ]/,kanji)
    assert.ok(meanings.length>0)
  }
  assert.equal(byWord.get('眼鏡').kana,'めがね')
  assert.equal(byWord.get('冷蔵庫').kana,'れいぞうこ')
  assert.equal(byWord.get('弁護士').thai,'ทนายความ')
  assert.equal(byWord.get('米').kana,'こめ')
})

test('only JLPT N4, N3, N2, N1 cards with unique kanji, kana and source meanings enter the deck', () => {
  const cards = readData('kanji.json')
  assert.ok(cards.length > 2100)
  assert.equal(new Set(cards.map(c => c.kanji)).size, cards.length)
  assert.deepEqual([...new Set(cards.map(c => c.level))].sort(), [1, 2, 3, 4])
  for (const c of cards) {
    assert.match(c.kanji, /^\p{Script=Han}$/u)
    assert.ok(c.kun.length || c.on.length)
    assert.ok(c.meanings.length)
  }
  assert.equal(cards.find(c => c.kanji === '会').level, 4)
  assert.equal(cards.find(c => c.kanji === '世').level, 4)
  assert.equal(cards.find(c => c.kanji === '猫').level, 3)
  assert.ok(!cards.some(c => c.kanji === '一'))
})

test('the local dictionary has a short Thai gloss per kanji even before Gemini setup', () => {
  const thai = readData('thai.json')
  for (const {kanji} of readData('kanji.json')) assert.match(thai[kanji], /[ก-ฮ]/, kanji)
  assert.match(thai['会'], /[ก-ฮ]/)
  assert.match(thai['世'], /[ก-ฮ]/)
  assert.equal(thai['猫'], 'แมว')
  assert.equal(thai['桜'], 'ซากุระ')
})
