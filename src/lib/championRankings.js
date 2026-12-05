import portraits from '../data/championPortraits.json' with { type: 'json' }

const championKey = name => name.toLowerCase().replace(/[^a-z0-9]/g, '')
// CommunityDragon's champion-summary catalog supplies both display names and client aliases.
const catalog = new Map()
for (const [id, name, alias] of portraits) {
  const champion = { name, portrait: `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/${id}.png` }
  catalog.set(championKey(name), champion)
  catalog.set(championKey(alias), champion)
}

export function rankChampions(playerMatches) {
  const champions = new Map()
  for (const { p } of playerMatches) {
    const recorded = p.champion?.trim()
    if (!recorded || recorded.toLowerCase() === 'unknown' || typeof p.won !== 'boolean') continue
    const metadata = catalog.get(championKey(recorded))
    const name = metadata?.name ?? recorded
    const champion = champions.get(name) ?? { name, portrait: metadata?.portrait, wins: 0, games: 0, augments: new Map() }
    champions.set(name, champion)
    champion.games++
    if (p.won) champion.wins++
    for (const pick of p.augments ?? []) {
      const augment = champion.augments.get(pick.id) ?? { id: pick.id, name: pick.name, wins: 0, games: 0 }
      augment.games++
      if (p.won) augment.wins++
      champion.augments.set(pick.id, augment)
    }
  }
  return [...champions.values()]
    .sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games || a.name.localeCompare(b.name))
    .slice(0, 5)
    .map(champion => ({
      ...champion,
      augments: [...champion.augments.values()]
        .filter(augment => augment.wins > 0)
        .sort((a, b) => b.wins - a.wins || a.games - b.games || a.name.localeCompare(b.name))
        .slice(0, 3),
    }))
}
