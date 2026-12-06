import { useEffect, useMemo, useState } from 'react'
import { rankChampions } from '../lib/championRankings'

const DEFAULT_LIMIT = 6
const rarityBorder = {
  kSilver: 'border-slate-400/50',
  kGold: 'border-amber-400/50',
  kPrismatic: 'border-fuchsia-400/50',
  kUnknown: 'border-hp-border',
}
const initials = name => String(name || '').replace(/[^A-Z0-9]/gi, '').slice(0, 2).toUpperCase() || '?'

export default function ChampionRankings({ playerMatches }) {
  const [showAll, setShowAll] = useState(false)
  useEffect(() => { setShowAll(false) }, [playerMatches])

  const allChampions = useMemo(
    () => rankChampions(playerMatches, { limit: Infinity }),
    [playerMatches],
  )
  const champions = showAll ? allChampions : allChampions.slice(0, DEFAULT_LIMIT)

  return <section className="mb-12" aria-labelledby="top-champions">
    <p className="text-[10px] font-bold tracking-[.2em] text-hp-accent">TOP CHAMPIONS</p>
    <div className="flex items-end justify-between gap-4 mt-1">
      <h2 id="top-champions" className="text-2xl font-bold">Most played champions</h2>
      {allChampions.length > 0 && (
        <span className="text-xs text-hp-muted">
          {showAll ? `Showing all ${allChampions.length}` : `Top ${Math.min(DEFAULT_LIMIT, allChampions.length)} of ${allChampions.length}`}
        </span>
      )}
    </div>
    <p className="text-xs text-hp-muted mt-2 mb-4 max-w-3xl">
      Ranked by completed games played. Ties favor higher win rate.
    </p>
    {champions.length ? <>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {champions.map((champion, index) => {
          const positive = champion.winRate >= 50
          const topBorder = index === 0 ? `border-t-2 ${positive ? 'border-t-emerald-400' : 'border-t-red-500'}` : ''
          return <li
            key={champion.name}
            className={`rounded-lg border border-hp-border bg-hp-surface p-5 flex flex-col justify-between ${topBorder}`}
          >
            <div>
              <div className="flex items-center justify-between text-[10px] font-bold tracking-widest text-hp-muted mb-3">
                <span>#{index + 1} · {champion.games} {champion.games === 1 ? 'GAME' : 'GAMES'}</span>
                <span>{champion.wins}W · {champion.losses}L</span>
              </div>
              <div className="flex items-center gap-3">
                {champion.portrait ? (
                  <img
                    src={champion.portrait}
                    alt=""
                    width="52"
                    height="52"
                    loading="lazy"
                    className="w-[52px] h-[52px] rounded-md border border-hp-border bg-hp-elevated object-cover shrink-0"
                  />
                ) : (
                  <div className="w-[52px] h-[52px] rounded-md border border-hp-border bg-hp-elevated grid place-items-center text-sm font-bold text-hp-muted shrink-0">
                    {initials(champion.name)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-lg leading-tight truncate">{champion.name}</h3>
                  <div className="flex items-baseline gap-2 mt-1">
                    <strong className={`text-2xl font-extrabold leading-none ${positive ? 'text-emerald-400' : 'text-red-400'}`}>
                      {champion.winRate}%
                    </strong>
                    <span className="text-[10px] font-semibold tracking-wider text-hp-muted uppercase">Win rate</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-hp-elevated overflow-hidden">
                    <div
                      className={`h-full rounded-full ${positive ? 'bg-emerald-400' : 'bg-red-400'}`}
                      style={{ width: `${champion.winRate}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-hp-border/60">
              <h4 className="mb-2 text-[10px] font-bold tracking-wider uppercase text-hp-muted">
                Top winning augments
              </h4>
              {champion.augments.length ? <ul className="space-y-1.5">
                {champion.augments.map(augment => (
                  <li
                    key={augment.id}
                    className={`flex items-center justify-between gap-2 rounded border ${rarityBorder[augment.rarity] || rarityBorder.kUnknown} bg-black/15 px-2.5 py-1.5 text-xs`}
                  >
                    <span className="truncate">{augment.name}</span>
                    <span className="shrink-0 tabular-nums text-hp-muted">
                      {augment.wins}W · {augment.losses}L
                    </span>
                  </li>
                ))}
              </ul> : (
                <p className="text-xs text-hp-muted">
                  {champion.wins ? 'No augment picks recorded in wins.' : 'No wins recorded yet.'}
                </p>
              )}
            </div>
          </li>
        })}
      </ol>
      {allChampions.length > DEFAULT_LIMIT && (
        <button
          type="button"
          onClick={() => setShowAll(prev => !prev)}
          className="mt-3 text-sm text-hp-accent hover:underline"
        >
          {showAll ? `Show top ${DEFAULT_LIMIT}` : `Show all ${allChampions.length} champions`}
        </button>
      )}
    </> : (
      <div className="border border-hp-border bg-hp-surface rounded-lg p-6 text-sm text-hp-muted">
        No completed games with a recorded champion yet.
      </div>
    )}
  </section>
}
