import portraits from '../data/championPortraits.json' with { type: 'json' }

const championKey = name => name.toLowerCase().replace(/[^a-z0-9]/g, '')
// CommunityDragon's champion-summary catalog supplies both display names and client aliases.
const catalog = new Map()
for (const [id, name, alias] of portraits) {
  const champion = { name, portrait: `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/${id}.png` }
  catalog.set(championKey(name), champion)
  catalog.set(championKey(alias), champion)
}

export function rankChampions(playerMatches, { limit = 6 } = {}) {
  const champions = new Map()
  for (const { p } of playerMatches ?? []) {
    const recorded = p?.champion?.trim()
    if (!recorded || recorded.toLowerCase() === 'unknown' || typeof p.won !== 'boolean') continue
    const metadata = catalog.get(championKey(recorded))
    const name = metadata?.name ?? recorded
    const champion = champions.get(name) ?? { name, portrait: metadata?.portrait, wins: 0, games: 0, augments: new Map() }
    champions.set(name, champion)
    champion.games++
    if (p.won) champion.wins++
    for (const pick of p.augments ?? []) {
      if (pick?.id == null) continue
      const augment = champion.augments.get(pick.id) ?? {
        id: pick.id,
        name: pick.name || `Augment ${pick.id}`,
        rarity: pick.rarity || 'kUnknown',
        wins: 0,
        games: 0,
      }
      if (augment.rarity === 'kUnknown' && pick.rarity) augment.rarity = pick.rarity
      augment.games++
      if (p.won) augment.wins++
      champion.augments.set(pick.id, augment)
    }
  }
  const ranked = [...champions.values()]
    .sort((a, b) => b.games - a.games || b.wins / b.games - a.wins / a.games || a.name.localeCompare(b.name))
  const limited = Number.isFinite(limit) ? ranked.slice(0, limit) : ranked
  return limited.map(champion => ({
    ...champion,
    losses: champion.games - champion.wins,
    winRate: Math.round(100 * champion.wins / champion.games),
    augments: [...champion.augments.values()]
      .filter(augment => augment.wins > 0)
      .sort((a, b) => b.wins - a.wins || a.games - b.games || a.name.localeCompare(b.name))
      .slice(0, 3)
      .map(augment => ({
        ...augment,
        losses: augment.games - augment.wins,
        winRate: Math.round(100 * augment.wins / augment.games),
      })),
  }))
}
