// The card next to a hovered node, or (pinned) with its options after a click.
import { useLayoutEffect, useRef } from 'react'
import Icon, { useEngine } from './Icon'
import { amount, list } from '../../lib/pz/engine'

function Li({ id, children, sub }) {
  return <li>{id && <span className="box"><Icon id={id} size={28} /></span>}<span>{children}{sub && <small>{sub}</small>}</span></li>
}

function Ways({ n, onRoute }) {
  const { R, name } = useEngine()
  if (n.ways.length < 2 || !n.step) return null
  return (
    <>
      <h4>Ways to make {name(n.id)}</h4>
      <div className="row">
        {n.ways.slice(0, 12).map((w) => <button key={w.r} type="button" aria-pressed={w.r === n.step.r} onClick={() => onRoute(n.id, w.r)}>{R[w.r].n}</button>)}
      </div>
    </>
  )
}

function StepBody({ n, me, pinned, on }) {
  const { R, P, stations, name, lv, met, autoKnown, toolsOf, pool, distinct, toolFace, toolLabel } = useEngine()
  const { r, m } = n.step, d = R[r]
  const levels = (a, w) => list(a.map(([k, l]) => `${P[k]} ${l}`), w)
  const benches = (d.bench || []).map((b) => ({ b, id: stations[b] }))
  const noSource = !d.all && !d.anyl && !d.mags && !d.res && !d.traits && !d.jobs
  return (
    <>
      <h3>{d.n}</h3>
      <p>{d.s} sec{m.q > 1 && `, makes ${m.q}`}{d.xp && `, gives ${d.xp.map(([k, x]) => `${x} ${P[k]} XP`).join(' and ')}`}</p>
      <h4>To {d.build ? 'build' : 'craft'} it</h4>
      <ul>
        {d.req?.map((q) => <Li key={q[0]}><span className={met(me, [q]) ? 'ok' : 'bad'}>{P[q[0]]} level {q[1]}</span> (you have {lv(me, q[0])})</Li>) ?? <Li>No skill level needed</Li>}
        <Li>{d.build ? 'Placed from the build menu' : d.bench ? `At a workstation: ${list(d.bench.map((b) => (stations[b] ? name(stations[b]) : b)))}` : d.surf ? 'Stand next to a surface, such as a table or counter' : d.where?.length ? `Where: ${d.where.join(', ')}` : 'No surface needed, can be done in your hands'}</Li>
        {!d.build && <Li>{d.dark ? 'Can be done in the dark' : 'Needs light, too dark and it is blocked'}</Li>}
        {d.outdoors && <Li>Must be outdoors</Li>}
      </ul>
      {pinned && benches.some((b) => b.id) && (
        <div className="row">
          {benches.filter((b) => b.id).map(({ id }) => <button key={id} type="button" onClick={() => on.goal(id)}><Icon id={id} size={24} />How to build: {name(id)}</button>)}
        </div>
      )}
      {toolsOf(r).length > 0 && (
        <>
          <h4>Tools (you keep them)</h4>
          <ul>
            {toolsOf(r).map((e, k) => {
              const any = distinct(pool(e))
              return (
                <Li key={k} id={toolFace(e)} sub={[e.sharp && 'must not be dull', e.wear && 'wears down with use'].filter(Boolean).join(', ')}>
                  {toolLabel(e)}
                  {pinned && any.length > 1 && <span className="any" title={any.map(name).join(', ')}>Any of: {any.slice(0, 12).map((i) => <span key={i} title={name(i)}><Icon id={i} size={24} /></span>)}{any.length > 12 && `+${any.length - 12}`}</span>}
                </Li>
              )
            })}
          </ul>
        </>
      )}
      <h4>Learning the recipe</h4>
      {!d.learn ? <p className="ok">Everyone knows this one from the start.</p> : (
        <>
          <ul>
            {d.all && <Li><b>Automatic</b> at {levels(d.all, 'and')}</Li>}
            {d.anyl && <Li><b>Automatic</b> at {levels(d.anyl, 'or')}</Li>}
            {d.mags?.map((i) => <Li key={i} id={i}><b>Read</b> {name(i).replace(/^Magazine: /, '')}</Li>)}
            {d.res && <Li id={d.res[0]} sub="right-click the item, then Research Craft"><b>Research</b> {list([...new Set(d.res.map(name))])}</Li>}
            {d.traits && <Li><b>Trait</b> {list(d.traits)}</Li>}
            {d.jobs && <Li><b>Occupation</b> {list(d.jobs)}</Li>}
            {noSource && <Li>No source found in the game files</Li>}
          </ul>
          {pinned && !autoKnown(me, r) && <div className="row"><button type="button" aria-pressed={!!me.known[r]} onClick={() => on.known(r)}>{me.known[r] ? 'You know this recipe' : 'Mark as learned'}</button></div>}
        </>
      )}
      {pinned && <Ways n={n} onRoute={on.route} />}
    </>
  )
}

function ItemBody({ n, pinned, on }) {
  const { I, R, name } = useEngine()
  if (n.fluid) return <><h3>{list(n.fluid[1])}</h3><p>{amount(n.need)} litres, in any suitable container.</p></>
  const d = I[n.id]
  const got = [d.butcher && `Butcher: ${list(d.butcher)}`, d.loot && 'Found as loot', d.forage && 'Found by foraging'].filter(Boolean)
  return (
    <>
      <h3>{name(n.id)}</h3>
      {n.step ? <p>Made with {R[n.step.r].n}.</p> : n.ways.length > 0 && <p>Can also be crafted: {R[n.ways[0].r].n}.</p>}
      {got.length > 0 && <><h4>{n.ways.length ? 'Or skip the crafting' : 'Where to get it'}</h4><ul>{got.map((g) => <Li key={g}>{g}</Li>)}</ul></>}
      {!got.length && !n.ways.length && <p>No recipe, loot or foraging source found in the game files.</p>}
      {n.slot?.o.length > 1 && (
        <>
          <h4>Any of these {n.slot.o.length} works</h4>
          {pinned ? (
            <div className="row">
              {n.slot.o.slice(0, 60).map((o) => <button key={o} type="button" aria-pressed={o === n.id} onClick={() => on.swap(n.slot.key, o)}><Icon id={o} size={24} />{name(o)}</button>)}
              {n.slot.o.length > 60 && <span>and {n.slot.o.length - 60} more</span>}
            </div>
          ) : <p className="more-hint">{n.slot.o.slice(0, 6).map(name).join(', ')}{n.slot.o.length > 6 && '…'}</p>}
        </>
      )}
      {pinned && <Ways n={n} onRoute={on.route} />}
      {pinned && n.depth > 0 && n.ways.length > 0 && (
        <div className="row">
          <button type="button" onClick={() => on.open(n.path, !n.open)}>{n.open ? 'Hide how to make it' : 'Show how to make it'}</button>
          <button type="button" onClick={() => on.goal(n.id)}>Open its own page</button>
        </div>
      )}
    </>
  )
}

export default function DetailCard({ n, isStep, pinned, me, anchor, on, onClose }) {
  const ref = useRef(null)
  // sit beside the node, flip or centre when there is no room, stay clear of the site header
  useLayoutEffect(() => {
    const el = ref.current, a = anchor()
    if (!el || !a) return
    const b = a.getBoundingClientRect(), c = el.getBoundingClientRect(), g = 14, top = 64
    // not innerWidth: anything overflowing the page on a phone inflates it
    const { clientWidth: vw, clientHeight: vh } = document.documentElement
    let x = b.right + g
    if (x + c.width > vw - 12) x = b.left - c.width - g
    if (x < 12) x = Math.max(12, (vw - c.width) / 2)
    el.style.left = `${x}px`
    el.style.top = `${Math.max(top, Math.min(b.top, vh - c.height - 12))}px`
  })
  return (
    <div ref={ref} className={`card ${pinned ? 'pin' : ''}`} role={pinned ? 'dialog' : 'tooltip'} aria-label="Details">
      {pinned && <button type="button" className="x" aria-label="Close" onClick={onClose}>×</button>}
      {isStep ? <StepBody n={n} me={me} pinned={pinned} on={on} /> : <ItemBody n={n} pinned={pinned} on={on} />}
      {!pinned && <p className="more-hint">Click for options</p>}
    </div>
  )
}
