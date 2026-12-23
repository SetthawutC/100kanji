import { readFile, rename, writeFile } from 'node:fs/promises'
import { translateMissing } from './gemini.mjs'

const filename = 'src/data/gemini.json'
const readJson = async file => JSON.parse(await readFile(file, 'utf8'))

export async function prepareTranslations(env) {
  const key = env.GEMINI_API_KEY?.trim()
  if (!key) return true
  const cards = await readJson('src/data/words.json')
  const cache = await readJson(filename).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return {}
  })
  const started = Date.now()
  const pending = cards.filter(c=>!cache[c.kanji]).length
  const batches = Math.ceil(pending/100)
  let processed = 0
  console.log('Gemini เหลือ', pending, 'คำ รวม', batches, 'ชุด')
  try {
    await translateMissing({
      cards, cache, key, model: env.GEMINI_MODEL || undefined,
      async save(result) {
        const tmp = filename + '.' + process.pid + '.tmp'
        await writeFile(tmp, JSON.stringify(result))
        await rename(tmp, filename)
        processed++
        const elapsed = (Date.now()-started)/1000
        const remaining = Math.round(elapsed/processed * (batches-processed))
        const count = cards.filter(c=>result[c.kanji]).length
        console.log('Gemini',count,'/',cards.length,'คำ • ใช้เวลา',Math.round(elapsed),'วินาที • เหลือประมาณ',remaining,'วินาที')
      }
    })
    return true
  } catch (error) {
    // Avoid logging request data or response bodies, including credential errors.
    const reason = /^Gemini HTTP \d+$/.test(error.message) ? error.message : 'Gemini แปลได้ไม่ครบ'
    console.warn(reason, 'ใช้คำแปลสำรองสำหรับคำที่เหลือ ลองใหม่ด้วย npm run translate')
    return false
  }
}

if (import.meta.main) {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    console.log('ใส่ GEMINI_API_KEY ใน .env เพื่อแปลด้วย Gemini')
  } else if (!await prepareTranslations(process.env)) process.exitCode = 1
}
