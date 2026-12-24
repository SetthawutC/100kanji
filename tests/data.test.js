import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const readData = file => JSON.parse(readFileSync('src/data/' + file, 'utf8'))

test('every vocabulary word has a verified reading, Thai translation, real JLPT N4-N1 level, and Joyo kanji', () => {
  const words = readData('words.json')
  const levels = new Map(readData('kanji.json').map(c => [c.kanji, c.level]))
  const byWord = new Map(words.map(w => [w.kanji, w]))
  assert.equal(words.length, byWord.size)
  assert.equal(words.length, 4124)

  const expectedByLevel = { 4: 284, 3: 1074, 2: 895, 1: 1871 }
  for (const [lvl, expected] of Object.entries(expectedByLevel)) {
    assert.equal(words.filter(w => w.level === Number(lvl)).length, expected, 'N' + lvl)
  }

  for (const { kanji, level, kana, thai, meanings } of words) {
    assert.match(kanji, /^\p{Script=Han}{1,3}$/u)
    assert.ok([1, 2, 3, 4].includes(level), kanji)
    assert.ok([...kanji].every(k => levels.has(k)), kanji)
    assert.match(kana, /^[ぁ-ゖー]+$/u, kanji)
    assert.match(thai, /[ก-ฮ]/, kanji)
    assert.doesNotMatch(thai, /[A-Za-z\t\r\n\u3040-\u30ff\u4e00-\u9fff]/, kanji)
    assert.ok(thai.length <= 38, kanji + ': ' + thai)
    assert.ok(meanings.length > 0, kanji)
  }

  // N5 words and non-JLPT words are excluded
  for (const excluded of ['学校', '会社', '仕事', '副官', '公使', '死力']) {
    assert.ok(!byWord.has(excluded), 'should exclude ' + excluded)
  }

  // Authentic JLPT word levels and readings
  assert.equal(byWord.get('歴史').level, 4)
  assert.equal(byWord.get('運転').level, 4)
  assert.equal(byWord.get('環境').level, 3)
  assert.equal(byWord.get('日本').level, 3)
  assert.equal(byWord.get('日本').kana, 'にほん')
  assert.equal(byWord.get('配偶者').level, 1)
  assert.equal(byWord.get('米').kana, 'こめ')
  assert.equal(byWord.get('字').kana, 'じ')
  assert.equal(byWord.get('文').kana, 'ぶん')
  assert.equal(byWord.get('力').kana, 'ちから')

  // First-sense trap & archaic-reading regressions fixed
  assert.match(byWord.get('運転').thai, /ขับรถ/)
  assert.notEqual(byWord.get('和').thai, 'ผลรวม')
  assert.notEqual(byWord.get('商').thai, 'ผลหาร')
  assert.match(byWord.get('配偶者').thai, /คู่สมรส/)
  assert.equal(byWord.get('空間').kana, 'くうかん')
  assert.match(byWord.get('空間').thai, /พื้นที่/)
  assert.equal(byWord.get('溝').kana, 'みぞ')
  assert.match(byWord.get('溝').thai, /ร่องน้ำ|คูน้ำ/)
  assert.equal(byWord.get('殿').kana, 'どの')
  assert.equal(byWord.get('個').kana, 'こ')
  assert.equal(byWord.get('歩').kana, 'ほ')
  assert.equal(byWord.get('機').kana, 'き')
  assert.equal(byWord.get('奴').kana, 'やつ')
  assert.equal(byWord.get('未').kana, 'み')
  assert.equal(byWord.get('一見').kana, 'いっけん')
  assert.equal(byWord.get('明白').kana, 'めいはく')
  assert.equal(byWord.get('墓地').kana, 'ぼち')
  assert.equal(byWord.get('地形').kana, 'ちけい')
  assert.equal(byWord.get('明後日').kana, 'あさって')
  assert.equal(byWord.get('三味線').kana, 'しゃみせん')
  assert.equal(byWord.get('施行').kana, 'しこう')
  assert.equal(byWord.get('仲人').kana, 'なこうど')
  assert.equal(byWord.get('問屋').kana, 'とんや')
  assert.equal(byWord.get('魂').kana, 'たましい')
  assert.equal(byWord.get('業').kana, 'ぎょう')
  assert.equal(byWord.get('件').kana, 'けん')
  assert.deepEqual(readData('gemini.json'), {})
})

test('all 2,136 AnchorI Joyo kanji (N5-N1) have unique kanji, kana readings and source meanings', () => {
  const cards = readData('kanji.json')
  assert.equal(cards.length, 2136)
  assert.equal(new Set(cards.map(c => c.kanji)).size, cards.length)
  assert.deepEqual([...new Set(cards.map(c => c.level))].sort(), [1, 2, 3, 4, 5])
  for (const c of cards) {
    assert.match(c.kanji, /^\p{Script=Han}$/u)
    assert.ok(c.kun.length || c.on.length)
    assert.ok(c.meanings.length)
  }
  assert.equal(cards.find(c => c.kanji === '人').level, 5)
  assert.equal(cards.find(c => c.kanji === '一').level, 5)
  assert.equal(cards.find(c => c.kanji === '会').level, 4)
  assert.equal(cards.find(c => c.kanji === '世').level, 4)
  assert.equal(cards.find(c => c.kanji === '猫').level, 3)
  assert.equal(cards.find(c => c.kanji === '剥').level, 1)
})

test('the local dictionary has a short Thai gloss per Joyo kanji including N5 compound constituents', () => {
  const thai = readData('thai.json')
  for (const { kanji } of readData('kanji.json')) {
    assert.match(thai[kanji], /[ก-ฮ]/, kanji)
    assert.doesNotMatch(thai[kanji], /[A-Za-z\t\r\n]/, kanji)
  }
  assert.equal(thai['人'], 'คน')
  assert.equal(thai['一'], 'หนึ่ง')
  assert.match(thai['会'], /[ก-ฮ]/)
  assert.match(thai['世'], /[ก-ฮ]/)
  assert.equal(thai['猫'], 'แมว')
  assert.equal(thai['桜'], 'ซากุระ')
})
