import { test } from 'node:test'
import assert from 'node:assert/strict'
import { translateMissing } from '../scripts/gemini.mjs'

const cards = [{kanji:'猫',meanings:['cat']},{kanji:'桜',meanings:['cherry tree']}]
const reply = content => Response.json({candidates:[{content:{parts:[{text:JSON.stringify(content)}]}}]})

test('compounds are translated as whole words with the correct reading', async () => {
  const cache = {}
  const kitchen = [{kanji:'冷蔵庫',kana:'れいぞうこ',meanings:['refrigerator']}]
  await translateMissing({cards:kitchen,cache,key:'test',request:async (_,options)=>{
    const prompt = JSON.parse(options.body).contents[0].parts[0].text
    assert.ok(prompt.includes('れいぞうこ'))
    return reply([{kanji:'冷',thai:'เย็น'},{kanji:'冷蔵庫',thai:'ตู้เย็น'}])
  }})
  assert.deepEqual(cache,{冷蔵庫:'ตู้เย็น'})
})

test('missing credentials still allow the app to start with existing translations', async () => {
  const cache = {猫:'แมว'}
  await translateMissing({cards, cache})
  assert.deepEqual(cache,{猫:'แมว'})
})

test('only new Thai answers for requested characters are accepted, independent of order', async () => {
  const cache = {猫:'แมว'}
  await translateMissing({cards, cache, key:'test', request: async () => reply([
    {kanji:'日',thai:'วัน'}, {kanji:'桜',thai:' ดอกซากุระ '}, {kanji:'猫',thai:'แมวป่า'}
  ])})
  assert.deepEqual(cache,{猫:'แมว',桜:'ดอกซากุระ'})
})

test('invalid or incomplete replies keep partial results and signal a retry', async () => {
  const cache = {}
  await assert.rejects(translateMissing({cards,cache,key:'test',request:async () =>
    reply([{kanji:'猫',thai:'แมว'}, {kanji:'桜',thai:'cherry'}])}))
  assert.deepEqual(cache,{猫:'แมว'})
  await assert.rejects(translateMissing({cards,cache,key:'test',request:async () => reply({})}))
  await assert.rejects(translateMissing({cards,cache,key:'test',request:async () => new Response(null,{status:429})}),/429/)
  assert.deepEqual(cache,{猫:'แมว'})
})

test('a missing row in one batch does not prevent later batches from translating',async ()=>{
  const cache = {}
  const batch = Array.from({length:101},(_,i)=>({kanji:String.fromCodePoint(0x4e00+i),meanings:['cue']}))
  const responses = [
    reply([{kanji:batch[0].kanji,thai:'หนึ่ง'}]),
    reply([{kanji:batch[100].kanji,thai:'ตัวสุดท้าย'}])
  ]
  await assert.rejects(translateMissing({cards:batch,cache,key:'test',request:async()=>responses.shift()}))
  assert.equal(cache[batch[100].kanji],'ตัวสุดท้าย')
})
