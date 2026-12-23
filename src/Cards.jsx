import { useEffect, useRef, useState } from 'react'
import { Bookmark, ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react'
import { translatedCount, vocabularyCount } from './notebook.js'

export function Level({n}) {
  return <span className={'level lvl'+n} title="ระดับของคันจิที่ยากที่สุดในคำ">N{n}</span>
}

export function BookmarkButton({kanji,saved,toggle}) {
  const label = (saved?'ยกเลิกการบันทึก ':'บันทึก ')+kanji
  return <button className="bookmark tool" aria-pressed={saved} aria-label={label} title={label} onClick={toggle}>
    <Bookmark size={20} fill={saved?'currentColor':'none'}/>
  </button>
}

export function Reading({kana,romaji,prefs}) {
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

export function SettingsDialog({prefs,toggle,close}) {
  return <Modal title="ตั้งค่าการแสดงผล" close={close}>
    <h2>ตั้งค่าการแสดงผล</h2>
    <p className="text-slate-600 mb-4">เลือกข้อมูลที่จะแสดงบนการ์ด</p>
    {[['kana','ฟุริงานะ','ふりがな'],['romaji','โรมาจิ','furigana'],['thai','คำแปล','ภาษาไทย']].map(([id,label,hint])=>
      <label className="preference flex items-center justify-between" key={id}>
        <span className="flex items-center gap-3"><b>{label}</b><small>{hint}</small></span>
        <input type="checkbox" role="switch" checked={prefs[id]} onChange={()=>toggle(id)}/>
      </label>)}
    <div className="note mt-5">
      <p>ชุดละ 100 คำ มีคันจิ 1 ตัว 25 คำ, 2 ตัว 50 คำ และ 3 ตัว 25 คำ</p>
      <p className="flex gap-1.5 items-center"><RotateCcw size={15}/> คำทบทวนจากชุดก่อนหน้า 10 คำ</p>
      <p>ระดับอิงจากคันจิที่ยากที่สุดในแต่ละคำ</p>
      <p className="mt-2">{translatedCount
        ? 'คำแปลจาก Gemini '+translatedCount.toLocaleString('th-TH')+' / '+vocabularyCount.toLocaleString('th-TH')+' คำ'
        : 'กำลังใช้คำแปลไทยที่มาพร้อมแอป'}</p>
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
            : card.primary.kana}</rt></ruby>{card.okuri && <span>{card.okuri}</span>}
        </div>
          <span className="romaji">{card.primary.romaji}</span>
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
