// Sorts every craftable item into tabs, and inside a tab onto the rung (skill level)
// where it unlocks. Colour, breed and brand variants of one recipe share one entry.

// skill: the level the rungs count. cats: game categories that land here when a
// recipe needs no crafting skill. face: item whose picture stands for the tab.
export const TABS = [
  { id: 'knapping', label: 'Knapping', skill: 'FlintKnapping', cats: ['Knapping'], face: 'Base.SharpedStone' },
  { id: 'carving', label: 'Carving', skill: 'Carving', cats: ['Carving'], face: 'Base.Needle_Bone' },
  { id: 'carpentry', label: 'Carpentry', skill: 'Woodwork', cats: ['Carpentry', 'Furniture', 'Barricades', 'Wall Coverings'], face: 'Base.Hammer' },
  { id: 'masonry', label: 'Masonry', skill: 'Masonry', cats: ['Masonry'], face: 'Base.ClayBrick' },
  { id: 'pottery', label: 'Pottery', skill: 'Pottery', cats: ['Pottery'], face: 'Base.Clay' },
  { id: 'blacksmithing', label: 'Blacksmithing', skill: 'Blacksmith', cats: ['Blacksmithing', 'Metalworking', 'Blade', 'Cookware', 'Armor', 'Tools'], face: 'Base.SmithingHammer' },
  { id: 'welding', label: 'Welding', skill: 'MetalWelding', cats: ['Welding'], face: 'Base.BlowTorch' },
  { id: 'glassmaking', label: 'Glassmaking', skill: 'Glassmaking', cats: ['Glassmaking'], face: 'Base.GlassBlowingPipe' },
  { id: 'tailoring', label: 'Tailoring', skill: 'Tailoring', cats: ['Tailoring'], face: 'Base.Thread' },
  { id: 'electrical', label: 'Electrical', skill: 'Electricity', cats: ['Electrical'], face: 'Base.ElectronicsScrap' },
  { id: 'weapons', label: 'Weapons', skill: 'Maintenance', cats: ['Weaponry'], face: 'Base.BaseballBat_Nails' },
  { id: 'hunting', label: 'Fishing & traps', skill: 'Trapping', cats: ['Fishing'], face: 'Base.TrapBox' },
  { id: 'cooking', label: 'Cooking', cats: ['Cooking'], face: 'Base.Pan' },
  { id: 'farming', label: 'Farming', cats: ['Farming'], face: 'Base.HandShovel' },
  { id: 'medical', label: 'Medical', cats: ['Medical'], face: 'Base.Bandage' },
  { id: 'survival', label: 'Survival', cats: ['Outdoors'], face: 'Build.LeanTo_Shelter' },
  { id: 'packing', label: 'Packing', cats: ['Packing'], face: 'Base.Garbagebag' },
]
const LEFTOVER = TABS.find((t) => t.id === 'survival'), PACKING = TABS.find((t) => t.id === 'packing')

// a recipe needing two skills belongs in both tabs
export function tabsOfRecipe(engine, r) {
  const d = engine.R[r]
  const bySkill = (d.req || []).map(([k, level]) => ({ tab: TABS.find((t) => t.skill === k), level })).filter((x) => x.tab)
  if (bySkill.length) return bySkill
  const tab = TABS.find((t) => t.cats.includes(d.c)) || (engine.isUnpacking(r) ? PACKING : LEFTOVER)
  return [{ tab, level: 0 }]
}

// one name for everything a recipe makes: "Mug", or the recipe's own name if it makes different things
function entryLabel(engine, r, outs) {
  const names = [...new Set(outs.map(([o]) => engine.name(o)))]
  if (names.length === 1) return names[0]
  const pickedByInput = outs.some((o) => o[2] != null)
  return pickedByInput || names.length > 3 ? engine.R[r].n : names[0]
}

export function buildLadders(engine) {
  const ladders = Object.fromEntries(TABS.map((t) => [t.id, new Map()]))
  const home = {} // item -> [{ tab, entry, r }]
  for (const r in engine.R) {
    const outs = engine.R[r].out.filter(([o]) => engine.makers[o]?.some((m) => m.r === r))
    if (!outs.length) continue
    const label = entryLabel(engine, r, outs)
    for (const { tab, level } of tabsOfRecipe(engine, r)) {
      const map = ladders[tab.id]
      const entry = map.get(label) || { label, tab: tab.id, level, recipes: [], items: [] }
      map.set(label, entry)
      // the easiest recipe decides the rung and the picture
      if (level < entry.level) { entry.level = level; entry.recipes.unshift(r) } else entry.recipes.push(r)
      for (const [o] of outs) {
        if (!entry.items.includes(o)) entry.items.push(o)
        ;(home[o] ??= []).push({ tab: tab.id, entry, r })
      }
    }
  }
  const rungs = {}
  for (const t of TABS) {
    const by = new Map()
    for (const e of [...ladders[t.id].values()].sort((a, b) => a.level - b.level || a.label.localeCompare(b.label))) {
      if (!by.has(e.level)) by.set(e.level, [])
      by.get(e.level).push(e)
    }
    rungs[t.id] = [...by].map(([level, entries]) => ({ level, entries }))
  }
  // where an item opens: the tab asked for if it is there, else the tab of its default recipe
  const find = (item, tabId) => {
    const at = home[item]
    if (!at) return null
    const inTab = tabId && at.filter((h) => h.tab === tabId)
    const pool = inTab?.length ? inTab : at
    for (const m of engine.makers[item]) { const hit = pool.find((h) => h.r === m.r); if (hit) return hit }
    return pool[0]
  }
  // one hit per name and tab, so eight identical mugs don't fill the list
  const index = []
  const seen = new Set()
  for (const item in home) {
    const { tab, entry } = find(item), n = engine.name(item), key = `${n}|${tab}`
    if (!seen.has(key)) { seen.add(key); index.push({ item, name: n, low: n.toLowerCase(), tab, level: entry.level }) }
  }
  // Wall (Basic), Wall (Advanced), Wall (Craftsman): same thing, so order by level
  const base = (h) => h.name.replace(/ \([^)]*\)$/, '')
  index.sort((a, b) => base(a).localeCompare(base(b)) || a.level - b.level || a.name.localeCompare(b.name))
  const search = (text, max = 40) => {
    const s = text.trim().toLowerCase()
    if (!s) return []
    const words = s.split(/\s+/)
    const score = (h) => (h.low === s ? 0 : h.low.startsWith(s) ? 1 : h.low.includes(` ${s}`) ? 2 : 3)
    return index.filter((h) => words.every((w) => h.low.includes(w))).sort((a, b) => score(a) - score(b)).slice(0, max)
  }
  return { rungs, find, search, home }
}
