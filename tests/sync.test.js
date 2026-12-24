import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeKanjiLevel, parseVocabularyRow, collectGlosses } from '../scripts/sync.mjs'

test('normalizeKanjiLevel parses N5..N1 and maps null Joyo kanji to 1', () => {
  assert.equal(normalizeKanjiLevel('N5'), 5)
  assert.equal(normalizeKanjiLevel('N4'), 4)
  assert.equal(normalizeKanjiLevel('N3'), 3)
  assert.equal(normalizeKanjiLevel('N2'), 2)
  assert.equal(normalizeKanjiLevel('N1'), 1)
  assert.equal(normalizeKanjiLevel(null), 1)
  assert.throws(() => normalizeKanjiLevel('N6'))
})

test('parseVocabularyRow validates 4-column TSV with explicit level 1..4', () => {
  assert.deepEqual(parseVocabularyRow('運転\tうんてん\t4\tการขับรถ / การเดินเครื่อง'), {
    kanji: '運転', preferred: 'うんてん', level: 4, thai: 'การขับรถ / การเดินเครื่อง'
  })
  assert.deepEqual(parseVocabularyRow('環境\t\t3\tสภาพแวดล้อม'), {
    kanji: '環境', preferred: '', level: 3, thai: 'สภาพแวดล้อม'
  })
  assert.throws(() => parseVocabularyRow('学校\tがっこう\t5\tโรงเรียน'))
  assert.throws(() => parseVocabularyRow('運転\t\tการขับรถ'))
  assert.throws(() => parseVocabularyRow('ABCD\t\t4\tทดสอบ'))
  assert.throws(() => parseVocabularyRow('運転\t\t4\t'))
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
  assert.ok(glosses.includes('working (capital)'))
  assert.equal(new Set(glosses).size, glosses.length)
  assert.ok(glosses.length <= 8)
})
