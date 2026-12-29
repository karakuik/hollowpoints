// /zomboid/:tab?item=Needle_Bone — every craftable thing in Project Zomboid, one tab per
// craft, laid out as a ladder of skill levels. Clicking an item opens its tree under its rung.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import dataUrl from '../../data/pz/recipes.json?url'
import Nav from '../../components/Nav'
import Meta from '../../components/Meta'
import Icon, { EngineContext, useEngine } from './Icon'
import Tree from './Tree'
import { createEngine, fromSlug, toSlug } from '../../lib/pz/engine'
import { TABS, buildLadders } from '../../lib/pz/ladder'
import './zomboid.css'

const linkTo = (tab, item) => `/zomboid/${tab}${item ? `?item=${encodeURIComponent(toSlug(item))}` : ''}`

let loading // the data is fetched once per visit, however often the page mounts
const loadData = () => (loading ??= fetch(dataUrl)
  .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
  .then((d) => { const engine = createEngine(d); return { engine, ladders: buildLadders(engine) } })
  .catch((e) => { loading = null; throw e }))

function useStored(key, initial) {
  const [v, set] = useState(() => { try { return { ...initial, ...JSON.parse(localStorage.getItem(key)) } } catch { return initial } })
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* private mode: keep it for this visit */ } }, [key, v])
  return [v, set]
}

function Search({ ladders, onPick }) {
  const [q, setQ] = useState(''), [sel, setSel] = useState(0), [open, setOpen] = useState(false)
  const box = useRef(null)
  const hits = useMemo(() => ladders.search(q), [ladders, q])
  const choose = (h) => { setQ(''); setOpen(false); box.current.blur(); onPick(h) }
  const show = open && q.trim() !== ''
  const key = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const k = Math.max(0, Math.min(hits.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)))
      setSel(k); document.getElementById(`pz-hit${k}`)?.scrollIntoView({ block: 'nearest' })
    }
    if (e.key === 'Enter' && hits[sel]) choose(hits[sel])
    if (e.key === 'Escape') setOpen(false)
  }
  return (
    <div className="search">
      <input ref={box} type="text" role="combobox" aria-label="Find something to craft" aria-expanded={show} aria-controls="pz-hits" aria-autocomplete="list"
        aria-activedescendant={show && hits.length ? `pz-hit${sel}` : undefined} autoComplete="off" placeholder="Find anything: bone needle, spear, mattress…"
        value={q} onChange={(e) => { setQ(e.target.value); setSel(0); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={key} />
      {show && (
        <ul id="pz-hits" role="listbox">
          {hits.map((h, k) => (
            <li key={`${h.item}${h.tab}`} id={`pz-hit${k}`} role="option" aria-selected={k === sel} onPointerDown={(e) => { e.preventDefault(); choose(h) }}>
              <Icon id={h.item} size={32} />{h.name}
              <small>{TABS.find((t) => t.id === h.tab).label}{h.level > 0 && ` ${h.level}`}</small>
            </li>
          ))}
          {!hits.length && <li className="none">Nothing craftable by that name</li>}
        </ul>
      )}
    </div>
  )
}

function Tile({ entry, tab, me, open, to }) {
  const { R, P, status, met } = useEngine()
  const states = entry.recipes.map((r) => status(me, r))
  const lit = states.some((s) => s.on), learn = !lit && states.some((s) => s.skill)
  const others = (R[entry.recipes[0]].req || []).filter(([k]) => k !== tab.skill)
  return (
    <Link to={to} replace className={`entry ${lit ? 'lit' : ''} ${open ? 'open' : ''}`} aria-expanded={open} preventScrollReset>
      <span className="tile">
        <Icon id={entry.items[0]} size={48} />
        {entry.items.length > 1 && <span className="kinds">{entry.items.length} kinds</span>}
        {learn && <span className="learn" title="You have the level, but still need to learn the recipe">Learn</span>}
      </span>
      <b>{entry.label}</b>
      {others.map((q) => <small key={q[0]} className={met(me, [q]) ? '' : 'no'}>+ {P[q[0]]} {q[1]}</small>)}
    </Link>
  )
}

function Opened({ entry, item, recipe, tab, me, setLevel, toggleKnown, onGoal }) {
  const { name, distinct } = useEngine()
  const ref = useRef(null)
  useEffect(() => {
    let live = true
    const go = (behavior) => live && ref.current.scrollIntoView({ block: 'start', behavior })
    if (document.fonts.status === 'loaded') go(matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')
    // opened from a link: the ladder above reflows when the fonts arrive, so wait for them
    else document.fonts.ready.then(() => requestAnimationFrame(() => go('auto')))
    return () => { live = false }
  }, [item, tab.id])
  const kinds = distinct(entry.items).includes(item) ? distinct(entry.items) : entry.items
  return (
    <section className="opened" ref={ref} aria-label={`How to make ${name(item)}`}>
      <div className="headline">
        <span className="face"><Icon id={item} size={48} /></span>
        <h2>{name(item)}</h2>
        <Link to={linkTo(tab.id)} replace className="close" preventScrollReset>Close</Link>
      </div>
      {kinds.length > 1 && (
        <div className="variants">
          <span>Pick a kind:</span>
          {kinds.map((i) => <Link key={i} to={linkTo(tab.id, i)} replace aria-current={i === item ? 'true' : undefined} title={name(i)} aria-label={name(i)}><Icon id={i} size={32} /></Link>)}
        </div>
      )}
      <Tree key={`${tab.id}|${item}`} goal={item} recipe={recipe} me={me} setLevel={setLevel} toggleKnown={toggleKnown} onGoal={onGoal} />
    </section>
  )
}

function Ladder({ tab, ladders, item, me, setLevel, toggleKnown, onGoal }) {
  const { P, lv, status } = useEngine()
  const rungs = ladders.rungs[tab.id], hit = item && ladders.find(item, tab.id)
  const mine = tab.skill ? lv(me, tab.skill) : 0
  const entries = rungs.flatMap((r) => r.entries)
  const can = entries.filter((e) => e.recipes.some((r) => status(me, r).on)).length
  return (
    <>
      <div className="levelbar">
        {tab.skill ? (
          <div className="pips" role="group" aria-label={`Your ${P[tab.skill]} level`}>
            <span>Your {P[tab.skill]} level</span>
            {Array.from({ length: 11 }, (_, l) => <button key={l} type="button" className={l <= mine ? 'on' : ''} aria-pressed={l === mine} onClick={() => setLevel(tab.skill, l)}>{l}</button>)}
          </div>
        ) : <span>No skill level needed for anything here.</span>}
        <span className="count"><b>{can}</b> of {entries.length} ready to make</span>
      </div>
      <div className="ladder">
        {rungs.map(({ level, entries: es }) => (
          <Fragment key={level}>
            <section className={`rung ${level <= mine ? 'reached' : ''}`} aria-label={level ? `${P[tab.skill]} level ${level}` : 'No level needed'}>
              <div className="lvl">{level ? <><small>Level</small>{level}</> : <small>No level needed</small>}</div>
              <div className="entries">
                {es.map((e) => {
                  const open = hit?.entry === e
                  return <Tile key={e.label} entry={e} tab={tab} me={me} open={open} to={linkTo(tab.id, open ? null : e.items[0])} />
                })}
              </div>
            </section>
            {hit && es.includes(hit.entry) && <Opened entry={hit.entry} item={item} recipe={hit.r} tab={tab} me={me} setLevel={setLevel} toggleKnown={toggleKnown} onGoal={onGoal} />}
          </Fragment>
        ))}
      </div>
    </>
  )
}

export default function Zomboid() {
  const { tab: tabId } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [loaded, setLoaded] = useState(null), [failed, setFailed] = useState(false)
  const [level, saveLevel] = useStored('pz-levels', { Strength: 5 })
  const [known, saveKnown] = useStored('pz-known', {})
  const me = useMemo(() => ({ level, known }), [level, known])

  const load = () => { setFailed(false); loadData().then(setLoaded, () => setFailed(true)) }
  useEffect(load, [])

  const tab = TABS.find((t) => t.id === tabId)
  if (!tab) return <Navigate to={linkTo(TABS[0].id)} replace />

  const asked = fromSlug(params.get('item'))
  const item = loaded?.engine.makers[asked] ? asked : null
  // an old or hand-typed link may name an item that lives in another tab
  const at = item && loaded.ladders.find(item, tab.id)
  if (at && at.tab !== tab.id) return <Navigate to={linkTo(at.tab, item)} replace />

  const setLevel = (k, l) => saveLevel((v) => ({ ...v, [k]: Math.min(10, Math.max(0, l)) }))
  const toggleKnown = (r) => saveKnown((v) => ({ ...v, [r]: !v[r] }))
  const goTo = (id) => { const h = loaded.ladders.find(id); if (h) navigate(linkTo(h.tab, id)) }

  return (
    <div className="min-h-screen bg-hp-bg text-hp-text">
      <Nav />
      <Meta title={item ? `${loaded.engine.name(item)} — Zomboid Crafting` : `${tab.label} — Zomboid Crafting`}
        description="Every craftable item in Project Zomboid Build 42 by skill level, with the full crafting tree, tools and substitutes for each." />
      <main className="pz">
        <div className="intro">
          <h1>Zomboid crafting</h1>
          <p>Set your level and everything you can make lights up. Click an item to see how.</p>
        </div>
        {failed && <p className="wait">Couldn't load the recipe data. <button type="button" onClick={load}>Try again</button></p>}
        {!loaded && !failed && <p className="wait" role="status">Loading recipes…</p>}
        {loaded && (
          <EngineContext.Provider value={loaded.engine}>
            <div className="finder"><Search ladders={loaded.ladders} onPick={(h) => navigate(linkTo(h.tab, h.item))} /></div>
            <nav className="tabs" aria-label="Crafts">
              {TABS.map((t) => <Link key={t.id} to={linkTo(t.id)} aria-current={t === tab ? 'page' : undefined} preventScrollReset><Icon id={t.face} size={32} />{t.label}</Link>)}
            </nav>
            <Ladder tab={tab} ladders={loaded.ladders} item={item} me={me} setLevel={setLevel} toggleKnown={toggleKnown} onGoal={goTo} />
          </EngineContext.Provider>
        )}
        {/* wording required by section 2.2 of the Indie Stone terms: keep it visible */}
        <footer>
          <p>Thanks to The Indie Stone for creating Project Zomboid (<a href="https://projectzomboid.com/" target="_blank" rel="noreferrer">https://projectzomboid.com/</a>), which made this possible. This is an unofficial fan production for non-commercial purposes made under the <a href="https://store.steampowered.com/eula/108600_eula_1" target="_blank" rel="noreferrer">Indie Stone Terms</a>.</p>
          {loaded && <p>Recipe data from Project Zomboid {loaded.engine.data.version}.</p>}
        </footer>
      </main>
    </div>
  )
}
