import { useDeferredValue, useEffect, useState } from 'react'
import {
  ArrowLeft, ArrowRight, Bookmark, BookOpen, CalendarDays, ChevronRight,
  History, LayoutGrid, List, RotateCcw, Search, SearchX, Settings, Shuffle, X
} from 'lucide-react'
import { dateLabel, entries, useNotebook } from './notebook.js'
import { decksForDay, filterCards } from './study.js'
import { CardDialog, SettingsDialog, BookmarkButton, Level, Reading } from './Cards.jsx'

const pages = [
  ['today', 'วันนี้', BookOpen], ['saved','บันทึกไว้',Bookmark], ['history','ประวัติ',History]
]

function Header({page, settings}) {
  return <header>
    <div className="page-width topbar flex items-center justify-between">
      <a href="#today" aria-label="Kanji Day" className="brand flex items-center">
        <img src="./capybara.svg" width="54" height="51" alt="" />
        <span>Kanji <em>Day</em></span>
      </a>
      <nav className="flex items-center" aria-label="เมนูหลัก">
        {pages.map(([id, label, Icon]) =>
          <a key={id} href={'#'+id} aria-current={page===id?'page':undefined}
            className="flex items-center justify-center gap-2">
            <Icon size={20} aria-hidden="true"/>{label}
          </a>)}
      </nav>
      <div className="utilities flex items-center gap-3 sm:gap-5">
        <button className="tool" aria-label="ตั้งค่า" onClick={settings}><Settings size={23}/></button>
      </div>
    </div>
  </header>
}

function DailyBanner({day, daily, start, changeSet}) {
  const total = daily.cards.length
  return <section className="banner relative overflow-hidden">
    <img className="scene absolute right-0 top-0 h-full" src="./fuji.webp" alt="" fetchPriority="high"/>
    <div className="relative banner-copy flex flex-col items-start">
      <div className="date flex items-center gap-2">
        <CalendarDays size={18}/><time dateTime={day}>{dateLabel(day)}</time>
      </div>
      <h1 className="relative">คันจิวันนี้
        <svg className="rays" width="38" height="37" viewBox="0 0 38 37" aria-hidden="true">
          <path d="M5 17Q8 6 7 3M15 22l12-14M20 32l14-4" fill="none" stroke="#ffb429" strokeWidth="4.8" strokeLinecap="round"/>
        </svg>
      </h1>
      <p className="daily-caption" aria-live="polite">ชุดที่ {daily.number ?? 1} · {total} คำ</p>
    </div>
    <div className="banner-actions">
      <button className="primary start" onClick={start}><BookOpen size={20}/>ดูทีละคำ</button>
      <button className="secondary start" onClick={()=>changeSet('reroll')}><Shuffle size={19}/>สุ่มใหม่</button>
      <button className="secondary start" onClick={()=>changeSet('next')}>ชุดถัดไป<ArrowRight size={19}/></button>
    </div>
  </section>
}

function Toolbar({size,level,setLevel,query,setQuery,list,changeView}) {
  return <div className="toolbar flex items-center justify-between">
    <div role="group" aria-label="ระดับ JLPT" className="filters flex items-center">
      {[0,4,3,2,1].map(n => <button key={n} className={'filter lvl'+n}
        aria-pressed={level===n} onClick={()=>setLevel(n)}>
        {n ? <><i/>{'N'+n}</> : <>ทั้งหมด <span>{size}</span></>}
      </button>)}
    </div>
    <div className="flex items-center gap-3 controls">
      <div className="search-field flex items-center">
        <Search size={19} aria-hidden="true"/>
        <input type="search" placeholder="ค้นหาคันจิ..." aria-label="ค้นหาคันจิ คำอ่าน หรือคำแปล"
          value={query} onChange={e=>setQuery(e.target.value)}/>
        {query && <button aria-label="ล้างคำค้น" onClick={()=>setQuery('')}><X size={17}/></button>}
      </div>
      <div className="switcher flex" role="group" aria-label="รูปแบบการแสดงผล">
        <button aria-label="มุมมองตาราง" aria-pressed={!list} onClick={()=>list && changeView()}><LayoutGrid size={20}/></button>
        <button aria-label="มุมมองรายการ" aria-pressed={list} onClick={()=>!list && changeView()}><List size={22}/></button>
      </div>
    </div>
  </div>
}

function KanjiCard({card, prefs, saved, review, open, save}) {
  return <article data-length={card.kanji.length} className="card relative">
    <button className="card-body" onClick={open} aria-label={'เปิด '+card.kanji+(review?' คำทบทวน':'')}>
      <span className="badges flex items-center gap-1.5">
        <Level n={card.level}/>
        {review && <span className="review-marker" title="คำทบทวนจากชุดก่อนหน้า"><RotateCcw size={15}/></span>}
      </span>
      <span lang="ja" className="glyph">{card.kanji}</span>
      {(prefs.kana||prefs.romaji) && <Reading readings={card.readings} prefs={prefs}/>}
      {prefs.thai && <span className="meaning">{card.thai}</span>}
    </button>
    <BookmarkButton saved={saved} toggle={save} kanji={card.kanji}/>
  </article>
}

function HistoryPage({days,open,today}) {
  return <>
    <h1 className="section-heading">ประวัติคำศัพท์</h1>
    <div className="grid gap-3">
      {Object.keys(days).sort().reverse().flatMap(day =>
        decksForDay(days[day]).map(({cards,number=1,replaced},index) =>
          <button key={day+'/'+index} onClick={()=>open(day,index)} className="day-row flex items-center text-left gap-4">
          <CalendarDays size={23}/>
          <span className="grow"><strong>{dateLabel(day)}{today===day?' · วันนี้':''}</strong>
            <span className="block text-sm text-slate-600">ชุดที่ {number} · {cards.length} คำ{replaced?' · ก่อนสุ่มใหม่':''}</span>
          </span>
          <span className="history-preview hidden sm:block" lang="ja">{cards.slice(0,5).join(' ')}</span>
          <ChevronRight size={21}/>
        </button>).reverse()
      )}
    </div>
  </>
}

function Collection({page,day,deck,notebook}) {
  const {book, toggleBookmark, togglePref, changeSet} = notebook
  const {bookmarks,prefs} = book
  const [level,setLevel] = useState(0)
  const [query,setQuery] = useState('')
  const deferred = useDeferredValue(query)
  const [dialog,setDialog] = useState(null)
  const daily = deck ?? book.days[day]
  const ids = page==='saved'?bookmarks:daily.cards
  const cards = ids.map(k=>entries[k]).filter(Boolean)
  const visible = filterCards(cards,level,deferred)
  function start() {
    setDialog({cards, start:0})
  }
  function draw(action) {
    setLevel(0)
    setQuery('')
    setDialog(null)
    changeSet(action)
  }
  return <>
    {page==='today' ? <DailyBanner day={day} daily={daily} start={start} changeSet={draw}/> :
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          {page==='history' && <a href="#history" className="back"><ArrowLeft size={17}/>ประวัติคำศัพท์</a>}
          <h1 className="section-heading">{page==='saved'?'คันจิที่บันทึกไว้':dateLabel(day)}</h1>
          {page==='history' && <p className="daily-caption">ชุดที่ {daily.number ?? 1}{daily.replaced?' · ก่อนสุ่มใหม่':''}</p>}
        </div>
        {cards.length>0 && <button className="primary" onClick={start}><BookOpen size={20}/>ดูทีละคำ</button>}
      </div>}
    {cards.length>0 && <Toolbar size={cards.length} {...{level,setLevel,query,setQuery}}
      list={prefs.list} changeView={()=>togglePref('list')}/>}
    {visible.length>0 ? <div className={prefs.list?'list-view grid':'card-grid grid'}>
      {visible.map((card,i)=><KanjiCard key={card.kanji} card={card} prefs={prefs}
        review={page!=='saved' && daily.reviews?.includes(card.kanji)}
        saved={bookmarks.includes(card.kanji)}
        open={()=>setDialog({cards:visible,start:i})} save={()=>toggleBookmark(card.kanji)}/>)}
    </div> : <div className="empty">
      {!cards.length ? <><Bookmark size={34}/><h2>ยังไม่มีคันจิที่บันทึกไว้</h2>
        <p>กดรูปที่คั่นบนการ์ดเพื่อเก็บคันจิไว้ทบทวน</p><a href="#today">ดูคันจิวันนี้</a></> :
        <><SearchX size={34}/><h2>ไม่พบคันจิในชุดนี้</h2>
        <button onClick={()=>{setQuery('');setLevel(0)}}>ล้างตัวกรอง</button></>}
    </div>}
    {dialog && <CardDialog {...dialog} bookmarks={bookmarks} toggleBookmark={toggleBookmark}
      close={()=>setDialog(null)}/>}
  </>
}

export default function App() {
  const notebook = useNotebook()
  const {book,today,temporary,togglePref} = notebook
  const [hash, setHash] = useState(location.hash)
  const [settings,setSettings] = useState(false)
  useEffect(()=>{
    function route() {
      setHash(location.hash)
      setSettings(false)
      window.scrollTo(0,0)
    }
    window.addEventListener('hashchange',route)
    return ()=>window.removeEventListener('hashchange',route)
  },[])
  const [name,date,deckParam] = hash.slice(1).split('/')
  const page = pages.some(([id])=>id===name) ? name : 'today'
  const hasHistoryDay = page==='history' && Object.hasOwn(book.days,date)
  const day = hasHistoryDay ? date : today
  const historyDecks = hasHistoryDay ? decksForDay(book.days[day]) : []
  const deckIndex = deckParam === undefined
    ? historyDecks.length-1 : /^\d+$/.test(deckParam) ? Number(deckParam) : -1
  const deck = historyDecks[deckIndex]
  return <>
    <a href="#main" className="skip-link" onClick={e=>{e.preventDefault();document.getElementById('main').focus()}}>ข้ามไปยังเนื้อหา</a>
    <Header page={page} settings={()=>setSettings(true)}/>
    <main className="page-width" id="main" tabIndex="-1">
      {temporary && <p className="warning" role="status">บันทึกข้อมูลลงเบราว์เซอร์ไม่ได้ ประวัติใหม่จะหายเมื่อปิดหรือโหลดหน้าใหม่</p>}
      {page==='history' && !deck
        ? <HistoryPage days={book.days} today={today} open={(date,index)=>{location.hash='history/'+date+'/'+index}}/>
        : <Collection key={page+day+'/'+deckIndex} {...{page,day,deck,notebook}}/>}
    </main>
    <footer className="page-width text-center">
      ข้อมูลจาก <a href="https://github.com/AnchorI/jlpt-kanji-dictionary">AnchorI JLPT Kanji Dictionary</a>, <a href="https://github.com/Bluskyo/JLPT_Vocabulary">JLPT Vocabulary</a> และ <a href="https://kanjiapi.dev/">KanjiAPI</a> · JMdict และ KANJIDIC © <a href="https://www.edrdg.org/edrdg/licence.html">EDRDG</a>
    </footer>
    {settings && <SettingsDialog prefs={book.prefs} toggle={togglePref} saveMix={notebook.saveMix} close={()=>setSettings(false)}/>}
  </>
}
