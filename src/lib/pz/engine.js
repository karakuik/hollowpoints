// Project Zomboid crafting engine: which recipes make an item, which route is the
// sensible default, and the tree of steps behind it. Pure functions over the
// generated src/data/pz/recipes.json (see scripts/pz/extract.py for the fields).

const LABEL = { sharpknife: 'sharp knife', smallsaw: 'small saw', crudesaw: 'crude saw', meatcleaver: 'meat cleaver', clubhammer: 'club hammer', ballpeenhammer: 'ball-peen hammer', smithinghammer: 'smithing hammer', hammerstone: 'hammerstone', sewingneedle: 'sewing needle', metalworkingpliers: 'metalworking pliers', metalworkingpunch: 'metalworking punch', metalworkingchisel: 'metalworking chisel', crudetongs: 'crude tongs', metalsaw: 'metal saw', drillmetal: 'metal drill', drillwood: 'wood drill', drillwoodpoor: 'crude drill', weldingmask: 'welding mask', sheetmetalsnips: 'sheet metal snips', lightmetalsnips: 'light metal snips', boltcutters: 'bolt cutters', mixingutensil: 'mixing utensil', knappingtool: 'knapping tool', dullknife: 'dull knife', smallpunch: 'small punch', headingtool: 'heading tool', knittingneedles: 'knitting needles', rollingpin: 'rolling pin', masonschisel: "mason's chisel", masonstrowel: "mason's trowel", crudechisel: 'crude chisel', mortarpestle: 'mortar and pestle', smallfiles: 'small files', carpentrychisel: 'carpentry chisel', choptree: 'axe', fleshingtool: 'fleshing tool', claytool: 'clay tool', breakfiber: 'fiber breaker', stonemaul: 'stone maul', canopener: 'can opener', pizzacutter: 'pizza cutter', startfire: 'fire starter', visegrips: 'vise grips', buildingkey: 'building key', usesbattery: 'battery-powered item' }
// typical item to picture a tool group with, where the obvious pick is wrong
const FACE = { sharpknife: 'KitchenKnife', drillmetal: 'HandDrill', choptree: 'Axe', startfire: 'Lighter' }

export const list = (a, w = 'or') => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ${w} ${a.at(-1)}`)
const cap = (s) => s && s[0].toUpperCase() + s.slice(1)
const uniq = (a) => [...new Set(a)]
export const amount = (q, e) => `${+q.toFixed(2)}${e?.uses ? ' uses' : ''}`

export function createEngine(data) {
  const { items: I, recipes: R, tags: T, perks: P, stations } = data
  const name = (id) => I[id]?.n || id

  // ---- inputs ----
  const pool = (e) => (e.i?.length ? e.i : (e.t || []).flatMap((t) => T[t] || []))
  const tagFace = (t) => {
    const k = t.slice(5), all = T[t] || []
    return all.find((i) => i === `Base.${FACE[k]}`) || all.find((i) => i.slice(5).toLowerCase() === k) || [...all].sort((a, b) => a.length - b.length)[0]
  }
  const toolFace = (e) => e.i?.[0] || (e.t && tagFace(e.t[0]))
  const toolLabel = (e) => {
    if (e.i?.length) { const n = uniq(e.i.map(name)); return list(n.slice(0, 4)) + (n.length > 4 ? '…' : '') }
    return cap(list((e.t || []).map((t) => LABEL[t.slice(5)] || t.slice(5))))
  }
  // colour variants share a name: one picture each is enough
  const distinct = (ids) => { const seen = new Set(); return ids.filter((i) => !seen.has(name(i)) && seen.add(name(i))) }
  const toolsOf = (r) => R[r].in.filter((e) => e.k && pool(e).length)

  // ---- which recipes make each item ----
  const makers = {}
  for (const [r, d] of Object.entries(R)) for (const [o, q, idx, src] of d.out) {
    const eats = d.in.some((e, n) => !e.k && pool(e).includes(o) && !(n === idx && src))
    if (!eats) (makers[o] ??= []).push({ r, q, idx, src })
  }
  const isUnpacking = (r) => !R[r].build && (R[r].c === 'Packing' || /^(unpack|open|pack|close|remove|dismantle|disassemble|take|empty|split|place|slice)/i.test(R[r].n))
  // items allowed in input n when aiming for m's output (a blue shirt needs the blue cloth)
  const options = (m, n) => (m.idx === n && m.src ? m.src : pool(R[m.r].in[n]))
  // a round trip (sheet > sheet rope > sheet) or plain unpacking is never the default route
  const eatsSlot = (m, id) => R[m.r].in.some((e, n) => !e.k && options(m, n).includes(id))
  for (const i in makers) for (const m of makers[i]) m.dull = isUnpacking(m.r) || R[m.r].in.some((e, n) => {
    const o = e.k ? [] : options(m, n)
    return o.length > 0 && o.every((x) => makers[x]?.some((b) => eatsSlot(b, i)))
  })

  // ---- rough "effort" score, picks the default route ----
  // findable items cap at 3, so recipes that loop into each other still get a real score
  const cost = {}
  for (const i in makers) cost[i] = makers[i].every((m) => m.dull) ? 1 : I[i]?.loot || I[i]?.forage || I[i]?.butcher ? 3 : 50
  const itemCost = (i) => cost[i] ?? 1
  const makeCost = (m) => {
    const d = R[m.r]
    let c = 1 - Math.min(m.q, 5) * 0.05 + (m.dull ? 6 : 0) + (d.bench || d.where ? 3 : 0)
    for (const [k, l] of d.req || []) if (k !== 'Strength') c += l * 0.2
    d.in.forEach((e, n) => { const o = options(m, n); if (!e.k && o.length) c += Math.min(...o.map(itemCost)) })
    return c
  }
  for (let go = true, k = 0; go && k < 60; k++) {
    go = false
    for (const i in makers) { const c = Math.min(...makers[i].map(makeCost)); if (c < cost[i] - 1e-9) { cost[i] = c; go = true } }
  }
  for (const i in makers) makers[i].sort((a, b) => makeCost(a) - makeCost(b))

  // ---- what the player can do. me = { level: {perk: n}, known: {recipe: true} } ----
  const lv = (me, k) => me.level[k] ?? 0
  const met = (me, a) => a.every(([k, l]) => lv(me, k) >= l)
  const autoKnown = (me, r) => { const d = R[r]; return !!(d.all && met(me, d.all)) || !!d.anyl?.some((x) => met(me, [x])) }
  const status = (me, r) => {
    const d = R[r], skill = met(me, d.req || []), learned = !d.learn || !!me.known[r] || autoKnown(me, r)
    return { skill, learned, on: skill && learned }
  }

  // The default for "any thread" is Thread itself when it can be found, not whichever
  // substitute scores lowest. It stays folded: nobody spins thread they can loot.
  const namesake = (e, o) => (e.t || []).map((t) => o.find((i) => i.slice(5).toLowerCase() === t.slice(5) && I[i]?.loot)).find(Boolean)

  // ---- the tree. pick = { route: {item: recipe}, swap: {slot: item}, open: {path: bool} } ----
  function buildTree(goal, pick) {
    const build = (id, need, depth, above, path, e, slot, folded) => {
      const ways = (makers[id] || []).filter((m) => !above.includes(id) && !m.src?.includes(id))
      const n = { id, need, depth, path, e, slot, ways, kids: [] }
      if (!ways.length) return n
      const m = ways.find((w) => w.r === pick.route[id]) || ways[0], d = R[m.r]
      n.open = depth === 0 || (pick.open[path] ?? (!folded && depth < 6 && !m.dull && !d.bench && !d.where))
      if (!n.open) return n
      // "uses" of a drainable item aren't whole items, so one craft is enough
      const runs = e?.uses ? 1 : Math.ceil(need / m.q)
      n.step = { r: m.r, m, runs }
      d.in.forEach((x, k) => {
        if (x.k && !x.f) return
        const o = options(m, k), at = `${path}/${k}`
        if (!o.length) { if (x.f) n.kids.push({ fluid: x.f, need: x.f[0] * runs, depth: depth + 1, path: at, ways: [], kids: [] }); return }
        if (x.k) return
        const key = `${m.r}/${k}`
        const known = namesake(x, o)
        const use = o.includes(pick.swap[key]) ? pick.swap[key] : known || [...o].sort((a, b) => itemCost(a) - itemCost(b))[0]
        n.kids.push(build(use, x.n * runs, depth + 1, [...above, id], at, x, { key, o }, use === known))
      })
      return n
    }
    return build(goal, 1, 0, [], '0')
  }

  const flatten = (n) => [n, ...n.kids.flatMap(flatten)]
  function summarize(root) {
    const nodes = flatten(root), gather = {}, tools = {}, perks = new Set()
    for (const n of nodes) {
      if (!n.step) {
        const key = n.fluid ? list(n.fluid[1]) : n.id + (n.e?.uses ? '|uses' : '')
        ;(gather[key] ??= { key, node: n, q: 0 }).q += n.need
        continue
      }
      const d = R[n.step.r]
      for (const e of toolsOf(n.step.r)) tools[toolLabel(e)] = e
      for (const f of ['req', 'all', 'anyl']) for (const [k] of d[f] || []) perks.add(k)
    }
    return { steps: nodes.filter((n) => n.step), gather: Object.values(gather), tools: Object.entries(tools), perks: [...perks] }
  }

  return { data, I, R, P, stations, name, pool, toolFace, toolLabel, toolsOf, distinct, makers, options, isUnpacking, lv, met, autoKnown, status, buildTree, summarize }
}

// ---- tree layout: raw items on the left, the goal on the right ----
export const COL = 390, ROW = 186
export function layoutTree(root) {
  const nodes = []
  let row = 0, deep = 0
  const place = (n) => {
    deep = Math.max(deep, n.depth + (n.step ? 0.6 : 0))
    n.kids.forEach(place)
    const h = n.step ? 1.12 : 1
    let y
    if (n.kids.length) y = (nodes.find((p) => p.n === n.kids[0]).y + nodes.find((p) => p.n === n.kids.at(-1)).y) / 2
    else { y = (row + h / 2) * ROW; row += h }
    nodes.push({ n, y })
  }
  place(root)
  for (const p of nodes) p.x = (deep - p.n.depth) * COL + 75
  return { nodes, W: deep * COL + 155, H: Math.max(row * ROW, 200) + 20 }
}

// ---- links: Base.Needle_Bone <-> Needle_Bone, Build.Forge stays whole ----
export const toSlug = (id) => id.replace(/^Base\./, '')
export const fromSlug = (s) => (s ? (s.includes('.') ? s : `Base.${s}`) : null)
