const responseSchema = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: { kanji: { type: 'STRING' }, thai: { type: 'STRING' } },
    required: ['kanji', 'thai']
  }
}

async function translateBatch(cards, key, model, request) {
  const input = cards.map(({kanji, kana, meanings}) => [kanji, kana, meanings.slice(0, 5)])
  const text = [
    'Translate each complete Japanese vocabulary word (1 to 3 kanji) into Thai for flashcards.',
    'Translate the whole word as a single unit. Match its provided reading and English dictionary sense.',
    'Return each input spelling exactly once in the kanji field, unchanged. Never split compounds.',
    'For thai give just one short natural Thai word or phrase, up to 26 characters.',
    'No transliteration, notes or formatting. Input [kanji, reading, cues]:', JSON.stringify(input)
  ].join('\n')
  const response = await request('https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    signal: AbortSignal.timeout(90000),
    body: JSON.stringify({
      contents: [{parts: [{text}]}],
      generationConfig: {responseMimeType: 'application/json', responseSchema}
    })
  })
  if (!response.ok) throw new Error('Gemini HTTP ' + response.status)
  const {candidates} = await response.json()
  const answer = candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text).join('')
  const rows = JSON.parse(answer)
  if (!Array.isArray(rows)) throw new Error('Invalid Gemini response')
  return rows
}

export async function translateMissing({
  cards, cache, key, model = 'gemini-3.1-flash-lite', request = fetch, save
}) {
  if (!key) return
  const missing = cards.filter(c => !cache[c.kanji])
  let incomplete = false
  for (let i = 0; i < missing.length; i += 100) {
    const batch = missing.slice(i, i + 100)
    const pending = new Set(batch.map(c => c.kanji))
    const rows = await translateBatch(batch, key, model, request)
    for (const row of rows) {
      if (!pending.has(row?.kanji) || typeof row.thai !== 'string') continue
      const gloss = row.thai.trim()
      if (!/^[ก-๛ ()ๆ-]{1,32}$/.test(gloss) || !/[ก-ฮ]/.test(gloss)) continue
      cache[row.kanji] = gloss
      pending.delete(row.kanji)
    }
    await save?.(cache)
    if (pending.size) incomplete = true
  }
  if (incomplete) throw new Error('Incomplete Gemini response')
}
