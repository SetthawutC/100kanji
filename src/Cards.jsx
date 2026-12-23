import { useEffect, useRef, useState } from 'react'
import { Bookmark, ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, X } from 'lucide-react'
import { translatedCount, vocabularyCount } from './notebook.js'
import { DEFAULT_MIX, isValidMix } from './study.js'

export function Level({n}) {
  return <span className={'level lvl'+n} title="ระดับของคันจิที่ยากที่สุดในคำ">N{n}</span>
}

export function BookmarkButton({kanji,saved,toggle}) {
  const label = (saved?'ยกเลิกการบันทึก ':'บันทึก ')+kanji
  return <button className="bookmark tool" aria-pressed={saved} aria-label={label} title={label} onClick={toggle}>
    <Bookmark size={20} fill={saved?'currentColor':'none'}/>
  </button>
}

export function Reading({readings, prefs}) {
  const kana = readings.map(r => r.kana).join(', ')
  const romaji = readings.map(r => r.romaji).join(', ')
  return <span className="reading">
    {prefs.kana && <span lang="ja">{kana}</span>}
    {prefs.kana && prefs.romaji && <i aria-hidden="true"/>}
    {prefs.romaji && <span className="romaji">{romaji}</span>}
  </span>
}

function Modal({title,close,children}) {
  const dialog = useRef(null)
  useEffect(()=>{
    const el = dialog.current
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog ref={dialog} aria-label={title} onCancel={close}
    onClick={e=>{if(e.target===dialog.current) close()}}>
    <div className="modal-body relative">
      <button className="close tool" onClick={close} aria-label="ปิด"><X size={22}/></button>
      {children}
    </div>
  </dialog>
}

function clampCount(value) {
  const n = Number.parseInt(value, 10)
  if (Number.isNaN(n)) return 0
  return Math.min(100, Math.max(0, n))
}

const cloneMix = mix => ({
  levels: { 4: mix.levels[4], 3: mix.levels[3], 2: mix.levels[2], 1: mix.levels[1] },
  lengths: [...mix.lengths]
})

const sameMix = (a, b) =>
  [4, 3, 2, 1].every(n => a.levels[n] === b.levels[n]) &&
  [0, 1, 2].every(i => a.lengths[i] === b.lengths[i])

function sumStatus(total) {
  if (total === 100) return { text: '100 / 100', valid: true }
  if (total < 100) return { text: 'ขาดอีก ' + (100 - total), valid: false }
  return { text: 'เกิน ' + (total - 100), valid: false }
}

function MixGroup({title, status, rows}) {
  return <div className="mix-group" role="group" aria-label={title}>
    <div className="mix-group-head">
      <h4>{title}</h4>
      <span className={'mix-total '+(status.valid?'is-valid':'is-invalid')} aria-live="polite">
        {status.text}
      </span>
    </div>
    {rows.map(row => <div className="mix-row" key={row.key}>
      <span className={'mix-label'+(row.dot?' '+row.dot:'')}>
        {row.dot && <i aria-hidden="true"/>}{row.label}
      </span>
      <div className="mix-stepper">
        <button type="button" aria-label={row.decLabel} disabled={row.value<=0}
          onClick={()=>row.onChange(row.value-5)}>
          <Minus size={15} aria-hidden="true"/>
        </button>
        <input type="number" min="0" max="100" inputMode="numeric"
          aria-label={row.inputLabel} value={row.value}
          onChange={e=>row.onChange(e.target.value)}/>
        <button type="button" aria-label={row.incLabel} disabled={row.value>=100}
          onClick={()=>row.onChange(row.value+5)}>
          <Plus size={15} aria-hidden="true"/>
        </button>
      </div>
    </div>)}
  </div>
}

export function SettingsDialog({prefs,toggle,saveMix,close}) {
  const [draft, setDraft] = useState(() => cloneMix(prefs.mix))
  const levelStatus = sumStatus(draft.levels[4] + draft.levels[3] + draft.levels[2] + draft.levels[1])
  const lengthStatus = sumStatus(draft.lengths[0] + draft.lengths[1] + draft.lengths[2])
  const valid = isValidMix(draft)
  const changed = !sameMix(draft, prefs.mix)
  const active = prefs.mix

  function setLevelCount(level, value) {
    setDraft(current => ({ ...current, levels: { ...current.levels, [level]: clampCount(value) } }))
  }
  function setLengthCount(index, value) {
    setDraft(current => {
      const lengths = [...current.lengths]
      lengths[index] = clampCount(value)
      return { ...current, lengths }
    })
  }
  function applyMix(applyNow) {
    if (!valid) return
    saveMix(draft, applyNow)
    close()
  }

  return <Modal title="ตั้งค่าการแสดงผล" close={close}>
    <h2>ตั้งค่าการแสดงผล</h2>
    <p className="text-slate-600 mb-3">เลือกข้อมูลที่จะแสดงบนการ์ด</p>
    {[['kana','ฟุริงานะ','ふりがな'],['romaji','โรมาจิ','furigana'],['thai','คำแปล','ภาษาไทย']].map(([id,label,hint])=>
      <label className="preference flex items-center justify-between" key={id}>
        <span className="flex items-center gap-3"><b>{label}</b><small>{hint}</small></span>
        <input type="checkbox" role="switch" checked={prefs[id]} onChange={()=>toggle(id)}/>
      </label>)}
    <section className="mix-settings" aria-labelledby="mix-settings-heading">
      <div className="mix-head">
        <h3 id="mix-settings-heading">ตั้งค่าการสุ่ม (100 คำ)</h3>
        <button type="button" className="mix-reset" onClick={()=>setDraft(cloneMix(DEFAULT_MIX))}>
          <RotateCcw size={14} aria-hidden="true"/>ค่าเริ่มต้น
        </button>
      </div>
      <div className="mix-groups">
        <MixGroup title="ระดับ JLPT" status={levelStatus} rows={[4, 3, 2, 1].map(n => ({
          key: 'n'+n,
          label: 'N'+n,
          dot: 'lvl'+n,
          value: draft.levels[n],
          inputLabel: 'จำนวนคำ N'+n,
          decLabel: 'ลด N'+n,
          incLabel: 'เพิ่ม N'+n,
          onChange: v => setLevelCount(n, v)
        }))}/>
        <MixGroup title="จำนวนคันจิในคำ" status={lengthStatus} rows={[0, 1, 2].map(i => ({
          key: 'len'+i,
          label: (i+1)+' ตัว',
          value: draft.lengths[i],
          inputLabel: 'จำนวนคำคันจิ '+(i+1)+' ตัว',
          decLabel: 'ลดคันจิ '+(i+1)+' ตัว',
          incLabel: 'เพิ่มคันจิ '+(i+1)+' ตัว',
          onChange: v => setLengthCount(i, v)
        }))}/>
      </div>
      <div className="mix-actions">
        <button type="button" className="secondary" disabled={!valid || !changed}
          onClick={()=>applyMix(false)}>บันทึกไว้ใช้ครั้งถัดไป</button>
        <button type="button" className="primary" disabled={!valid}
          onClick={()=>applyMix(true)}>บันทึกและสุ่มชุดใหม่</button>
      </div>
    </section>
    <div className="note mt-4">
      <p>ชุดละ 100 คำ · N4 {active.levels[4]} / N3 {active.levels[3]} / N2 {active.levels[2]} / N1 {active.levels[1]}</p>
      <p>คันจิ 1 ตัว {active.lengths[0]} คำ, 2 ตัว {active.lengths[1]} คำ และ 3 ตัว {active.lengths[2]} คำ</p>
      <p className="flex gap-1.5 items-center"><RotateCcw size={15}/> คำทบทวนจากชุดก่อนหน้า 10 คำ</p>
      <p>ระดับอิงจากคันจิที่ยากที่สุดในแต่ละคำ</p>
      <p className="mt-2">{translatedCount
        ? 'คำแปลจาก Gemini '+translatedCount.toLocaleString('th-TH')+' / '+vocabularyCount.toLocaleString('th-TH')+' คำ'
        : 'คำแปลไทยพร้อมใช้งานครบ '+vocabularyCount.toLocaleString('th-TH')+' คำ'}</p>
      <p>ประวัติและที่คั่นเก็บไว้ในเบราว์เซอร์นี้</p>
    </div>
  </Modal>
}

function Readings({title,items}) {
  if (!items.length) return null
  return <div className="reading-row">
    <b>{title}</b>
    <div>{items.map(({kana,romaji},i)=>
      <span key={i}><span lang="ja">{kana}</span> <small>{romaji}</small></span>)}</div>
  </div>
}

export function CardDialog({cards, start, bookmarks, toggleBookmark, close}) {
  const [index,setIndex] = useState(start)
  const card = cards[index]
  const k = card.kanji
  return <Modal title="รายละเอียดคันจิ" close={close}>
      <div className="flex items-center gap-3">
        <Level n={card.level}/>
        <span className="text-sm text-slate-600">{index+1} / {cards.length}</span>
        <BookmarkButton kanji={k} saved={bookmarks.includes(k)} toggle={()=>toggleBookmark(k)}/>
      </div>
      <div aria-live="polite" key={k} className="card-detail">
        <div className="study-glyph" data-length={k.length} lang="ja">
          <ruby>{k}<rt>{card.okuri ? card.primary.kana.slice(0,-card.okuri.length)
            : card.readings.map(r => r.kana).join(', ')}</rt></ruby>{card.okuri && <span>{card.okuri}</span>}
        </div>
          <span className="romaji">{card.readings.map(r => r.romaji).join(', ')}</span>
          <h2>{card.thai}</h2>
          {card.parts ? <div className="more-readings">
            {card.parts.map((part,i)=><div className="part" key={i}>
              <span lang="ja">{part.kanji}</span>
              <Level n={part.level}/><span>{part.thai}</span>
            </div>)}
          </div> : <div className="more-readings">
            <Readings title="เสียงอง" items={card.on}/>
            <Readings title="เสียงคุน" items={card.kun}/>
            <div className="reading-row"><b>จำนวนขีด</b><span>{card.strokes} ขีด</span></div>
          </div>}
      </div>
      <div className="detail-actions flex items-center justify-between gap-3 mt-5">
        <button className="secondary grow" disabled={!index} onClick={()=>setIndex(index-1)}><ChevronLeft size={21}/>ก่อนหน้า</button>
        <button className="primary grow" disabled={index===cards.length-1} onClick={()=>setIndex(index+1)}>ถัดไป<ChevronRight size={21}/></button>
      </div>
  </Modal>
}
