import { useMemo } from 'react'
import { rankChampions } from '../lib/championRankings'

export default function ChampionRankings({ playerMatches }) {
  const champions = useMemo(() => rankChampions(playerMatches), [playerMatches])
  return <section className="mb-10" aria-labelledby="top-champions">
    <h2 id="top-champions" className="text-2xl font-bold">Top champions by win rate</h2>
    <p className="mt-1 mb-4 text-xs text-hp-muted">From completed games. Ties favor the champion played more often.</p>
    {champions.length ? <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {champions.map(champion => <li key={champion.name} className="rounded-lg border border-hp-border bg-hp-surface p-4">
        <div className="flex items-center gap-3">
          {champion.portrait && <img src={champion.portrait} alt="" width="52" height="52" className="rounded-md" />}
          <div>
            <h3 className="font-bold">{champion.name}</h3>
            <strong className="text-emerald-400">{Math.round(100 * champion.wins / champion.games)}% WR</strong>
            <span className="ml-2 text-xs text-hp-muted">{champion.wins}W · {champion.games - champion.wins}L</span>
          </div>
        </div>
        <h4 className="mt-4 mb-2 text-xs text-hp-muted">Augments with the most wins</h4>
        {champion.augments.length ? <ul className="space-y-1">
          {champion.augments.map(augment => <li key={augment.id} className="flex items-center justify-between gap-2 rounded border border-hp-border px-2 py-1.5 text-xs">
            <span>{augment.name}</span>
            <span className="shrink-0 text-hp-muted">{augment.wins}W · {augment.games - augment.wins}L</span>
          </li>)}
        </ul> : <p className="text-xs text-hp-muted">{champion.wins ? 'No augment picks recorded in wins.' : 'No wins recorded yet.'}</p>}
      </li>)}
    </ol> : <p className="text-sm text-hp-muted">No completed games with a recorded champion yet.</p>}
  </section>
}
