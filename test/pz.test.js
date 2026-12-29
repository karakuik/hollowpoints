import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { createEngine, fromSlug, layoutTree, toSlug } from '../src/lib/pz/engine.js'
import { TABS, buildLadders, tabsOfRecipe } from '../src/lib/pz/ladder.js'

const engine = createEngine(JSON.parse(readFileSync(new URL('../src/data/pz/recipes.json', import.meta.url))))
const ladders = buildLadders(engine)
const none = { route: {}, swap: {}, open: {} }
const all = (n) => [n, ...n.kids.flatMap(all)]

describe('pz tree', () => {
  it('builds and lays out a finite tree for every craftable item', () => {
    for (const item in engine.makers) {
      const root = engine.buildTree(item, none), { nodes, W, H } = layoutTree(root)
      assert.equal(nodes.length, all(root).length, item)
      assert.ok(Number.isFinite(W + H), item)
      assert.equal(new Set(nodes.map((p) => p.n.path)).size, nodes.length, item)
    }
  })

  it('swaps an ingredient', () => {
    const slot = engine.buildTree('Base.Mattress', none).kids.find((k) => k.slot?.o.length > 1).slot
    const other = slot.o.at(-1)
    assert.ok(engine.buildTree('Base.Mattress', { ...none, swap: { [slot.key]: other } }).kids.some((k) => k.id === other))
  })

  it('follows a chosen route', () => {
    const [item, ways] = Object.entries(engine.makers).find(([, w]) => w.length > 2 && w.every((m) => !m.src))
    assert.equal(engine.buildTree(item, { ...none, route: { [item]: ways[2].r } }).step.r, ways[2].r)
  })

  it('defaults to thread for thread, folded', () => {
    const kid = engine.buildTree('Base.Mattress', none).kids.find((k) => k.slot?.o.includes('Base.Thread'))
    assert.equal(kid.id, 'Base.Thread')
    assert.equal(kid.open, false)
  })

  it('includes buildable structures', () => {
    const wall = engine.buildTree('Build.WoodenWallLvl1', none)
    assert.ok(wall.kids.length > 0)
    assert.equal(wall.step.runs, 1)
  })
})

describe('pz skill checks', () => {
  it('needs both the level and the recipe', () => {
    const r = Object.keys(engine.R).find((k) => engine.R[k].learn && engine.R[k].req && !engine.R[k].all && !engine.R[k].anyl)
    const level = Object.fromEntries(engine.R[r].req)
    assert.equal(engine.status({ level: {}, known: {} }, r).on, false)
    assert.deepEqual(engine.status({ level, known: {} }, r), { skill: true, learned: false, on: false })
    assert.equal(engine.status({ level, known: { [r]: true } }, r).on, true)
  })
})

describe('pz ladders', () => {
  it('gives every craftable item a place, and every tab a real picture', () => {
    for (const item in engine.makers) assert.ok(ladders.find(item), item)
    for (const t of TABS) assert.ok(engine.I[t.face], t.face)
  })

  it('puts a recipe on the rung of its required level', () => {
    for (const t of TABS.filter((x) => x.skill)) for (const { level, entries } of ladders.rungs[t.id]) for (const e of entries) {
      const levels = e.recipes.map((r) => engine.R[r].req?.find(([k]) => k === t.skill)?.[1] ?? 0)
      assert.equal(Math.min(...levels), level, `${t.id}/${e.label}`)
    }
  })

  it('lists a two-skill recipe in both tabs', () => {
    const r = Object.keys(engine.R).find((k) => { const q = (engine.R[k].req || []).map((x) => x[0]); return q.includes('Blacksmith') && q.includes('Tailoring') })
    assert.deepEqual(tabsOfRecipe(engine, r).map((x) => x.tab.id).sort(), ['blacksmithing', 'tailoring'])
  })

  it('collapses variants into one entry', () => {
    assert.ok(ladders.find(engine.R.OpenPacketOfSeeds.out[0][0], 'farming').entry.items.length > 20)
  })
})

describe('pz search and links', () => {
  it('finds items and structures by partial words', () => {
    assert.match(ladders.search('bone nee')[0].name, /needle/i)
    assert.deepEqual(ladders.search(''), [])
    assert.ok(ladders.search('wooden wall').some((h) => h.item.startsWith('Build.')))
  })

  it('orders quality tiers by level', () => {
    assert.deepEqual(ladders.search('wooden wall (').map((h) => h.level), [2, 4, 6])
  })

  it('round-trips item links', () => {
    for (const id of ['Base.Needle_Bone', 'Build.Forge']) assert.equal(fromSlug(toSlug(id)), id)
  })

  it('keeps the thread groups the substitutes rely on', () => {
    const names = (t) => engine.distinct(engine.data.tags[t]).map(engine.name)
    assert.ok(names('base:thread').includes('Dental Floss'))
    assert.ok(!names('base:heavythread').includes('Thread'))
  })
})
