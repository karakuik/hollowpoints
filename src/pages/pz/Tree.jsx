// One item's crafting tree: ingredients on the left, the finished item on the right,
// plus what to gather, which tools to carry and which skills matter.
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Icon, { useEngine } from './Icon'
import DetailCard from './DetailCard'
import usePanZoom from './usePanZoom'
import { amount, layoutTree, list } from '../../lib/pz/engine'

const STRIP = 5 // substitutes pictured on a node before "+N"

function Substitutes({ n }) {
  const { name, distinct } = useEngine()
  if (!n.slot || n.slot.o.length < 2) return null
  const others = distinct([n.id, ...n.slot.o]).slice(1)
  if (!others.length) return null
  return (
    <span className="subs">
      <i>or</i>
      {others.slice(0, STRIP).map((o) => <span key={o} title={name(o)}><Icon id={o} size={24} /></span>)}
      {others.length > STRIP && <i>+{others.length - STRIP}</i>}
    </span>
  )
}

function ItemNode({ n, x, y, ...rest }) {
  const { name } = useEngine()
  const style = { left: x - 72, top: y - (n.depth ? 60 : 70) }
  if (n.fluid) return (
    <button type="button" className="node item raw" style={style} {...rest}>
      <span className="tile">
        <svg width="44" height="54" viewBox="0 0 44 54" aria-hidden="true"><path d="M22 2C32 18 40 26 40 35a18 17 0 0 1-36 0C4 26 12 18 22 2Z" fill="#2f8fb5" /><path d="M12 35a10 10 0 0 0 8 10" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></svg>
        <span className="qty">{amount(n.need)} L</span>
      </span>
      <b>{list(n.fluid[1])}</b>
    </button>
  )
  return (
    <button type="button" className={`node item ${n.depth ? '' : 'root'} ${n.step ? '' : 'raw'}`} style={style} {...rest}>
      <span className="tile">
        <Icon id={n.id} size={n.depth ? 64 : 80} />
        {(n.need > 1 || n.e?.uses) && <span className="qty">{n.e?.uses ? amount(n.need, n.e) : `×${amount(n.need)}`}</span>}
        {n.ways.length > 0 && !n.open && <span className="more">+</span>}
      </span>
      <b>{name(n.id)}</b>
      <Substitutes n={n} />
    </button>
  )
}

function StepNode({ n, x, y, me, ...rest }) {
  const { R, P, stations, name, status, met, toolsOf, pool, distinct, toolFace, toolLabel } = useEngine()
  const d = R[n.step.r], s = status(me, n.step.r)
  const bench = d.bench?.[0]
  const place = d.build ? 'Build menu' : bench ? (stations[bench] ? name(stations[bench]) : bench) : d.surf ? 'Surface' : d.where?.[0]
  return (
    <button type="button" className={`node step ${s.on ? 'on' : ''}`} style={{ left: x - 98, top: y }} {...rest}>
      <strong>{d.n}{n.step.runs > 1 && ` ×${n.step.runs}`}</strong>
      <span className="chips">
        {d.req?.map((q) => <span key={q[0]} className={`chip ${met(me, [q]) ? 'yes' : 'no'}`}>{P[q[0]]} {q[1]}</span>)}
        {d.learn && <span className={`chip ${s.learned ? 'yes' : 'no'}`}>{s.learned ? 'Recipe known' : 'Learn recipe'}</span>}
        {place && <span className="chip">{place}</span>}
        {!d.dark && <span className="chip">Light</span>}
      </span>
      {toolsOf(n.step.r).length > 0 && (
        <span className="tools">
          {toolsOf(n.step.r).map((e, k) => {
            const more = distinct(pool(e)).length - 1
            return <span className="t" key={k} title={toolLabel(e)}><Icon id={toolFace(e)} size={32} />{more > 0 && <i>+{more}</i>}</span>
          })}
        </span>
      )}
    </button>
  )
}

const curve = (x1, y1, x2, y2) => `M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`

export default function Tree({ goal, recipe, me, setLevel, toggleKnown, onGoal }) {
  const engine = useEngine()
  const { R, P, name, status, lv, toolFace } = engine
  const [pick, setPick] = useState(() => ({ route: recipe ? { [goal]: recipe } : {}, swap: {}, open: {} }))
  const [card, setCard] = useState(null) // { path, step, pinned }

  const root = useMemo(() => engine.buildTree(goal, pick), [engine, goal, pick])
  const { nodes, W, H } = useMemo(() => layoutTree(root), [root])
  const sum = useMemo(() => engine.summarize(root), [engine, root])
  const size = useMemo(() => ({ W, H }), [W, H])
  const { stage, world, fit, zoom, dragging, wasDrag } = usePanZoom(size, () => setCard(null))
  const [height, setHeight] = useState(420)

  // as tall as the tree needs, never taller than most of the window
  useLayoutEffect(() => {
    const z = Math.min(1, Math.max(0.5, (stage.current.clientWidth - 30) / W))
    setHeight(Math.round(Math.min(Math.max(H * z + 40, 340), Math.max(document.documentElement.clientHeight * 0.72, 340))))
  }, [W, H, stage])
  useLayoutEffect(fit, [fit, height])

  useEffect(() => {
    if (!card) return
    const key = (e) => { if (e.key === 'Escape') setCard(null) }
    const scroll = (e) => { if (e.target === document) setCard(null) }
    window.addEventListener('keydown', key)
    document.addEventListener('scroll', scroll)
    return () => { window.removeEventListener('keydown', key); document.removeEventListener('scroll', scroll) }
  }, [card])

  const holder = useRef(null)
  const shown = card && nodes.find((p) => p.n.path === card.path && (!card.step || p.n.step))
  const handlers = (n, step) => ({
    'data-node': `${n.path}${step ? 's' : 'i'}`,
    // movement check: a node scrolled under a resting cursor is not a hover
    onPointerMove: (e) => {
      if (e.pointerType !== 'mouse' || card?.pinned || dragging() || !(e.movementX || e.movementY)) return
      if (card?.path !== n.path || card.step !== step) setCard({ path: n.path, step })
    },
    onFocus: (e) => { if (!card?.pinned && e.currentTarget.matches(':focus-visible')) setCard({ path: n.path, step }) },
    onBlur: () => setCard((c) => (c && !c.pinned ? null : c)),
    onPointerLeave: () => { if (card && !card.pinned) setCard(null) },
    onClick: () => { if (!wasDrag()) setCard({ path: n.path, step, pinned: true }) },
  })
  const on = {
    goal: onGoal,
    known: toggleKnown,
    route: (id, r) => setPick((p) => ({ ...p, route: { ...p.route, [id]: r } })),
    swap: (key, id) => setPick((p) => ({ ...p, swap: { ...p.swap, [key]: id } })),
    open: (path, v) => { setPick((p) => ({ ...p, open: { ...p.open, [path]: v } })); setCard(null) },
  }

  const ready = sum.steps.filter((n) => status(me, n.step.r).on).length
  const at = Object.fromEntries(nodes.map((p) => [p.n.path, p]))
  const wires = nodes.filter((p) => p.n.step).flatMap(({ n, x, y }) => {
    const sx = x - 195, lit = status(me, n.step.r).on
    return [curve(sx + 98, y, x - 46, y), ...n.kids.map((c) => curve(at[c.path].x + 46, at[c.path].y, sx - 98, y))].map((d) => ({ d, lit }))
  })

  return (
    <div className="tree">
      <div className="stage" ref={stage} style={{ minHeight: height }} onPointerDown={(e) => { if (!e.target.closest('.node')) setCard(null) }}>
        <div className="world" ref={world}>
          <svg className="wires" aria-hidden="true">
            {wires.map((w, k) => <path key={k} d={w.d} />)}
            {wires.map((w, k) => <path key={`f${k}`} className={`in ${w.lit ? 'on' : ''}`} d={w.d} />)}
          </svg>
          <div ref={holder}>
            {nodes.map(({ n, x, y }) => (
              <Fragment key={n.path}>
                {n.step && <StepNode n={n} x={x - 195} y={y} me={me} {...handlers(n, true)} />}
                <ItemNode n={n} x={x} y={y} {...handlers(n, false)} />
              </Fragment>
            ))}
          </div>
        </div>
        <div className="zoom">
          <button type="button" aria-label="Zoom in" onClick={() => zoom(1.25)}>+</button>
          <button type="button" aria-label="Zoom out" onClick={() => zoom(0.8)}>−</button>
          <button type="button" onClick={() => { setCard(null); fit() }}>Fit</button>
        </div>
      </div>

      <aside style={{ '--h': `${height}px` }}>
        <p className="ready">{sum.steps.length} {sum.steps.length === 1 ? 'step' : 'steps'}, {ready === sum.steps.length ? 'all ready for you' : `${ready} ready for you`}</p>
        <section>
          <h3>Gather</h3>
          <ul>
            {sum.gather.map(({ key, node: n, q }) => (
              <li key={key}>
                <span className="box">{n.fluid ? 'L' : <Icon id={n.id} size={32} />}</span>
                {n.fluid ? list(n.fluid[1]) : name(n.id)}
                <span className="n">{n.fluid ? `${amount(q)} L` : n.e?.uses ? amount(q, n.e) : `×${amount(q)}`}</span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3>Tools to have on you</h3>
          <ul>
            {sum.tools.map(([label, e]) => <li key={label}><span className="box"><Icon id={toolFace(e)} size={32} /></span>{label}</li>)}
            {!sum.tools.length && <li>None</li>}
          </ul>
        </section>
        {sum.perks.length > 0 && (
          <section>
            <h3>Your levels</h3>
            {sum.perks.map((k) => (
              <div className="skill" key={k}>
                <span>{P[k]}</span>
                <button type="button" aria-label={`Lower ${P[k]}`} onClick={() => setLevel(k, lv(me, k) - 1)}>−</button>
                <output>{lv(me, k)}</output>
                <button type="button" aria-label={`Raise ${P[k]}`} onClick={() => setLevel(k, lv(me, k) + 1)}>+</button>
              </div>
            ))}
          </section>
        )}
      </aside>

      {shown && (
        <DetailCard key={`${card.path}${card.step}${card.pinned}`} n={shown.n} isStep={card.step} pinned={card.pinned} me={me} on={on} onClose={() => setCard(null)}
          anchor={() => holder.current?.querySelector(`[data-node="${card.path}${card.step ? 's' : 'i'}"]`)} />
      )}
    </div>
  )
}
