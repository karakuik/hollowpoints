import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Layout from '../components/Layout'
import Meta from '../components/Meta'
import WrappedDeck from '../components/WrappedDeck'
import portraits from '../data/championPortraits.json'
import {
  copyPlayerWrappedCard,
  copySquadWrappedCard,
  downloadPlayerWrappedCard,
  downloadSquadWrappedCard,
} from '../lib/wrappedShareCard'

const FALLBACK_LOCK_MS = Date.parse('2026-12-15T15:00:00-08:00')

function CountUp({ value, decimals = 0, prefix = '', suffix = '', duration = 680 }) {
  const target = Number(value)
  const valid = Number.isFinite(target)
  const [display, setDisplay] = useState(valid ? target : 0)

  useEffect(() => {
    if (!valid) return
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced || target === 0) {
      setDisplay(target)
      return
    }
    let rafId
    const start = performance.now()
    const step = now => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(target * eased)
      if (progress < 1) rafId = requestAnimationFrame(step)
      else setDisplay(target)
    }
    setDisplay(0)
    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [target, valid, duration])

  if (!valid) return <>{value}</>
  const formatted = decimals > 0
    ? display.toFixed(decimals)
    : Math.round(display).toLocaleString()
  return <>{prefix}{formatted}{suffix}</>
}

function useLockCountdown(lockAtMs = FALLBACK_LOCK_MS) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  const remaining = lockAtMs - now
  if (remaining <= 0) {
    return { locked: true, label: '2026 Final Archive · Locked Dec 15' }
  }
  const totalMinutes = Math.floor(remaining / 60_000)
  const days = Math.floor(totalMinutes / (60 * 24))
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
  const mins = totalMinutes % 60
  const parts = []
  if (days > 0) parts.push(`${days}d`)
  if (hours > 0 || days > 0) parts.push(`${hours}h`)
  parts.push(`${mins}m`)
  return { locked: false, label: `Live Preview · Locks in ${parts.join(' ')} (Dec 15 · 3 PM PT)` }
}

const championKey = name => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '')
const portraitCatalog = new Map()
for (const [id, name, alias] of portraits) {
  const url = `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/${id}.png`
  portraitCatalog.set(championKey(name), url)
  portraitCatalog.set(championKey(alias), url)
}

const champPortrait = name => portraitCatalog.get(championKey(name)) || null
const initials = name => String(name || '').replace(/[^A-Z0-9]/gi, '').slice(0, 2).toUpperCase() || '?'
const shortName = riotId => String(riotId || '').split('#')[0] || riotId

function wrappedPlayerLink(riotId) {
  const idx = String(riotId || '').lastIndexOf('#')
  if (idx <= 0) return '/first-blood/wrapped/2026'
  return `/first-blood/wrapped/2026/player/${encodeURIComponent(riotId.slice(0, idx))}?tag=${encodeURIComponent(riotId.slice(idx + 1))}`
}

const RARITY_STYLES = {
  kSilver: 'border-slate-300/40 bg-slate-400/10 text-slate-100',
  kGold: 'border-amber-300/50 bg-amber-400/15 text-amber-100',
  kPrismatic: 'border-fuchsia-400/60 bg-fuchsia-500/20 text-fuchsia-100',
  kUnknown: 'border-white/15 bg-white/5 text-white/80',
}

function ChampAvatar({ name, size = 48 }) {
  const [broken, setBroken] = useState(false)
  const src = champPortrait(name)
  if (!src || broken) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-lg border border-white/15 bg-white/10 grid place-items-center text-xs font-black text-white/75 shrink-0"
      >
        {initials(name)}
      </div>
    )
  }
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      onError={() => setBroken(true)}
      style={{ width: size, height: size }}
      className="rounded-lg border border-white/20 bg-black/40 object-cover shrink-0"
    />
  )
}

function AugmentIcon({ id, name }) {
  const [broken, setBroken] = useState(false)
  if (broken) return null
  return (
    <img
      src={`/first-blood/augments/${Number(id)}.png`}
      alt={name}
      width={36}
      height={36}
      onError={() => setBroken(true)}
      className="w-9 h-9 rounded-md border border-white/20 bg-black/40 object-cover shrink-0"
    />
  )
}

function PlayerPill({ name, sub, highlight = false }) {
  return (
    <Link
      to={wrappedPlayerLink(name)}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
        highlight
          ? 'border-white/30 bg-white/15 text-white hover:bg-white/25'
          : 'border-white/15 bg-white/[0.06] text-white/90 hover:bg-white/15'
      }`}
    >
      <span>{shortName(name)}</span>
      {sub && <span className="text-[10px] text-white/60">{sub}</span>}
    </Link>
  )
}

function StatTile({ label, value, sub, accent = 'text-white' }) {
  return (
    <div className="rounded-2xl border border-white/15 bg-white/[0.06] p-4 backdrop-blur-sm">
      <div className="text-[10px] font-bold tracking-[0.18em] uppercase text-white/55">{label}</div>
      <div className={`mt-1.5 text-3xl sm:text-4xl font-black tracking-tight tabular-nums ${accent}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-white/70">{sub}</div>}
    </div>
  )
}

function buildPlayerSlides(data, { onCopyLink, copied, onCopyImage, imageStatus }) {
  const { player, volume, firstBlood, champions, mayhem, peaks, squad, archetype } = data
  const slides = []

  // 1. Intro & Volume
  const bingeQuip = volume.busiestDay?.games >= 15
    ? `${volume.busiestDay.games} games on ${volume.busiestDay.dateLabel}. Everything okay at home?`
    : volume.busiestDay?.games >= 8
      ? `${volume.busiestDay.games} games on ${volume.busiestDay.dateLabel}. Pure Mayhem endurance.`
      : `Peak hour: ${volume.peakHour.label} PT (${volume.peakHour.games} games).`

  slides.push({
    id: 'volume',
    shortLabel: '2026 Volume',
    theme: 'crimson',
    render: () => (
      <div className="space-y-6">
        <div className="wrapped-rise">
          <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-rose-300">FIRST BLOOD WRAPPED · 2026</p>
          <h1 className="mt-2 text-4xl sm:text-6xl font-black tracking-tight leading-[1.02]">
            {shortName(player.riotId)},<br />
            <span className="text-rose-400">you queued <CountUp value={volume.games} /> times.</span>
          </h1>
          <p className="mt-3 text-base sm:text-lg text-white/75 max-w-xl">{bingeQuip}</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 wrapped-rise-2">
          <StatTile label="Est. Hours" value={<CountUp value={volume.estimatedHours} decimals={1} suffix="h" />} sub="on the Abyss" accent="text-rose-300" />
          <StatTile
            label="Win Rate"
            value={volume.winRate != null ? <CountUp value={volume.winRate} suffix="%" /> : '—'}
            sub={
              volume.completedGames
                ? (volume.completedGames < volume.games
                    ? `${volume.wins}W–${volume.losses}L (${volume.completedGames} w/ W-L)`
                    : `${volume.wins}W · ${volume.losses}L`)
                : 'Outcomes untracked'
            }
            accent={volume.winRate >= 50 ? 'text-emerald-300' : 'text-red-300'}
          />
          <StatTile label="Peak Hour" value={volume.peakHour.label} sub={`${volume.lateNightPct}% after midnight`} />
          <StatTile
            label="Hot / Cold"
            value={volume.completedGames ? <CountUp value={volume.longestWinStreak} suffix="W" /> : '—'}
            sub={volume.completedGames ? `Worst tilt: ${volume.longestLossStreak}L` : 'Outcomes untracked'}
            accent={volume.completedGames ? 'text-amber-300' : 'text-white/60'}
          />
        </div>

        {/* Mini monthly bar chart */}
        <div className="rounded-2xl border border-white/15 bg-white/[0.05] p-4 wrapped-rise-3">
          <div className="flex items-center justify-between text-[10px] font-bold tracking-[0.18em] uppercase text-white/55 mb-3">
            <span>2026 Activity by Month</span>
            {volume.busiestMonth?.games > 0 && (
              <span className="text-rose-300">Busiest: {volume.busiestMonth.label} ({volume.busiestMonth.games})</span>
            )}
          </div>
          <div className="grid grid-cols-12 items-end gap-1.5 h-20">
            {volume.months.map(m => {
              const max = Math.max(1, ...volume.months.map(x => x.games))
              const heightPct = m.games ? Math.max(12, Math.round((m.games / max) * 100)) : 4
              return (
                <div key={m.month} className="flex flex-col items-center gap-1 h-full justify-end">
                  <div
                    className={`w-full rounded-t-sm transition-all ${m.games ? 'bg-gradient-to-t from-rose-600 to-rose-300' : 'bg-white/10'}`}
                    style={{ height: `${heightPct}%` }}
                    title={`${m.label}: ${m.games} games`}
                  />
                  <span className="text-[9px] font-semibold text-white/50">{m.label[0]}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    ),
  })

  // 2. Predator vs Prey (First Blood & First Death)
  const fbRoast = firstBlood.fastestFD && firstBlood.fastestFD.seconds <= 55
    ? `You didn't even survive to ${firstBlood.fastestFD.timeLabel} before handing 400g to ${shortName(firstBlood.fastestFD.killer)}.`
    : firstBlood.firstBloods > firstBlood.firstDeaths
      ? `More hunter than hunted — ${firstBlood.firstBloods} First Bloods to ${firstBlood.firstDeaths} First Deaths.`
      : firstBlood.firstDeaths > firstBlood.firstBloods
        ? `Somebody had to check the bush first. Thank you for your ${firstBlood.firstDeaths} sacrifices.`
        : `Dead even: ${firstBlood.firstBloods} First Bloods and ${firstBlood.firstDeaths} First Deaths.`

  slides.push({
    id: 'first-blood',
    shortLabel: 'First Blood',
    theme: 'red',
    render: () => (
      <div className="space-y-6">
        <div className="wrapped-rise">
          <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-red-400">PREDATOR OR PREY</p>
          <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight leading-tight">
            <CountUp value={firstBlood.firstBloods} /> First Bloods.<br />
            <span className="text-red-400"><CountUp value={firstBlood.firstDeaths} /> First Deaths.</span>
          </h2>
          <p className="mt-3 text-base text-white/75">{fbRoast}</p>
        </div>

        <div className="grid grid-cols-3 gap-3 wrapped-rise-1">
          <StatTile label="FB Rate" value={<CountUp value={firstBlood.fbRate} suffix="%" />} sub={firstBlood.winRateAfterFB != null ? `${firstBlood.winRateAfterFB}% WR after FB` : `${firstBlood.firstBloods} kills`} accent="text-rose-300" />
          <StatTile label="FD Rate" value={<CountUp value={firstBlood.fdRate} suffix="%" />} sub={firstBlood.winRateAfterFD != null ? `${firstBlood.winRateAfterFD}% WR after FD` : `${firstBlood.firstDeaths} deaths`} accent="text-amber-300" />
          <StatTile label="Bystander" value={<CountUp value={firstBlood.bystanderRate} suffix="%" />} sub="stayed out of it" />
        </div>

        <div className="grid sm:grid-cols-2 gap-3 wrapped-rise-2">
          {firstBlood.fastestFB && (
            <div className="rounded-2xl border border-rose-400/35 bg-rose-500/10 p-4">
              <div className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-rose-300">FASTEST FIRST BLOOD</div>
              <div className="mt-2 flex items-center gap-3">
                <ChampAvatar name={firstBlood.fastestFB.champion} size={46} />
                <div className="min-w-0">
                  <div className="text-3xl font-black tabular-nums">{firstBlood.fastestFB.timeLabel}</div>
                  <div className="text-xs text-white/80 truncate">
                    On <b>{firstBlood.fastestFB.champion}</b> vs {shortName(firstBlood.fastestFB.victim)}
                  </div>
                  <div className="text-[11px] text-white/55">{firstBlood.fastestFB.dateLabel}</div>
                </div>
              </div>
            </div>
          )}

          {firstBlood.fastestFD && (
            <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4">
              <div className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-amber-300">FASTEST FIRST DEATH</div>
              <div className="mt-2 flex items-center gap-3">
                <ChampAvatar name={firstBlood.fastestFD.champion} size={46} />
                <div className="min-w-0">
                  <div className="text-3xl font-black tabular-nums text-amber-200">{firstBlood.fastestFD.timeLabel}</div>
                  <div className="text-xs text-white/80 truncate">
                    On <b>{firstBlood.fastestFD.champion}</b> to {shortName(firstBlood.fastestFD.killer)}
                  </div>
                  <div className="text-[11px] text-white/55">{firstBlood.fastestFD.dateLabel}</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {(firstBlood.nemesis?.count >= 2 || firstBlood.favoritePrey?.count >= 2 || firstBlood.slowestLobbyFB) && (
          <div className="rounded-2xl border border-white/15 bg-white/[0.05] p-4 flex flex-wrap items-center justify-between gap-3 text-xs wrapped-rise-3">
            {firstBlood.nemesis?.count >= 2 && (
              <div>
                <span className="text-white/55 uppercase tracking-wider font-bold">2026 Nemesis: </span>
                <b className="text-red-300">{shortName(firstBlood.nemesis.name)}</b> ({firstBlood.nemesis.count}× FB on you)
              </div>
            )}
            {firstBlood.favoritePrey?.count >= 2 && (
              <div>
                <span className="text-white/55 uppercase tracking-wider font-bold">Favorite Prey: </span>
                <b className="text-emerald-300">{shortName(firstBlood.favoritePrey.name)}</b> ({firstBlood.favoritePrey.count}× FB'd)
              </div>
            )}
            {firstBlood.slowestLobbyFB && (
              <div>
                <span className="text-white/55 uppercase tracking-wider font-bold">Most Pacifist Lobby: </span>
                <b>{firstBlood.slowestLobbyFB.timeLabel}</b> before First Blood ({firstBlood.slowestLobbyFB.dateLabel})
              </div>
            )}
          </div>
        )}
      </div>
    ),
  })

  // 3. Top Champions + Pocket vs Intervention
  if (champions.topChampions.length) {
    slides.push({
      id: 'champions',
      shortLabel: 'Champions',
      theme: 'violet',
      render: () => (
        <div className="space-y-5">
          <div className="wrapped-rise">
            <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-violet-300">YOUR 2026 ROSTER</p>
            <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight">
              {champions.uniqueCount} unique champions.<br />
              <span className="text-violet-300">{champions.topChampions[0].name} led the way.</span>
            </h2>
          </div>

          <ol className="space-y-2 wrapped-rise-1">
            {champions.topChampions.map((c, idx) => (
              <li
                key={c.name}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-5 text-sm font-black text-violet-300">#{idx + 1}</span>
                  <ChampAvatar name={c.name} size={40} />
                  <div className="min-w-0">
                    <div className="font-bold text-sm sm:text-base truncate">{c.name}</div>
                    <div className="text-[11px] text-white/60">
                      {c.games} games{c.avgKills != null ? ` · ${c.avgKills} avg kills` : ''}{c.pentakills ? ` · ${c.pentakills} penta` : ''}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`text-lg font-black tabular-nums ${c.winRate == null ? 'text-white/60' : c.winRate >= 50 ? 'text-emerald-300' : 'text-red-300'}`}>
                    {c.winRate != null ? `${c.winRate}%` : '—'}
                  </div>
                  {c.completed > 0 && (
                    <div className="text-[10px] text-white/55">
                      {c.wins}W · {c.losses}L{c.completed < c.games ? ` (${c.completed} tracked)` : ''}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>

          {(champions.pocketPick || champions.interventionPick) && (
            <div className="grid sm:grid-cols-2 gap-3 wrapped-rise-2">
              {champions.pocketPick && (
                <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-3.5 flex items-center gap-3">
                  <ChampAvatar name={champions.pocketPick.name} size={44} />
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold tracking-widest uppercase text-emerald-300">UNSTOPPABLE PICK</div>
                    <div className="font-bold truncate">{champions.pocketPick.name} · {champions.pocketPick.winRate}% WR</div>
                    <div className="text-[11px] text-white/70">{champions.pocketPick.wins}W–{champions.pocketPick.losses}L. Free win button.</div>
                  </div>
                </div>
              )}
              {champions.interventionPick && (
                <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-3.5 flex items-center gap-3">
                  <ChampAvatar name={champions.interventionPick.name} size={44} />
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold tracking-widest uppercase text-red-300">INTERVENTION NEEDED</div>
                    <div className="font-bold truncate">{champions.interventionPick.name} · {champions.interventionPick.winRate}% WR</div>
                    <div className="text-[11px] text-white/70">{champions.interventionPick.wins}W–{champions.interventionPick.losses}L. Please hit reroll.</div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ),
    })
  }

  // 4. Mayhem Augments, Items & Summoner Spells (only if any tracked)
  const hasMayhemSlide = mayhem.augmentGames > 0 || mayhem.spellGames > 0 || mayhem.itemGames > 0
  if (hasMayhemSlide) {
    const habitHeadline = mayhem.topAugments.length
      ? `${mayhem.topAugments[0].name} had you in a chokehold.`
      : mayhem.heartsteels >= 10
        ? `${mayhem.heartsteels} Heartsteels. Certified CLANG addict.`
        : mayhem.snowballPct >= 65
          ? `${mayhem.snowballPct}% Snowball rate. Pure psycho energy.`
          : `Your Mayhem build habits, exposed.`

    slides.push({
      id: 'mayhem',
      shortLabel: 'Mayhem Habits',
      theme: 'fuchsia',
      render: () => (
        <div className="space-y-5">
          <div className="wrapped-rise">
            <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-fuchsia-300">AUGMENTS & BUILD CRIMES</p>
            <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight leading-tight">{habitHeadline}</h2>
          </div>

          {mayhem.topAugments.length > 0 && (
            <div className="space-y-2 wrapped-rise-1">
              <div className="flex items-center justify-between text-[10px] font-bold tracking-[0.18em] uppercase text-white/55">
                <span>Most-Picked Augments</span>
                {mayhem.prismatic.picks > 0 && (
                  <span className="text-fuchsia-300">
                    Prismatics: {mayhem.prismatic.picks} picks{mayhem.prismatic.winRate != null ? ` (${mayhem.prismatic.winRate}% WR)` : ''}
                  </span>
                )}
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {mayhem.topAugments.map(aug => (
                  <div
                    key={aug.id}
                    className={`flex items-center gap-3 rounded-xl border p-3 ${RARITY_STYLES[aug.rarity] || RARITY_STYLES.kUnknown}`}
                  >
                    <AugmentIcon id={aug.id} name={aug.name} />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm truncate">{aug.name}</div>
                      <div className="text-[11px] opacity-80">
                        {aug.games} picks{aug.winRate != null ? ` · ${aug.winRate}% WR` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mayhem.signatureCombo && (
            <div className="rounded-2xl border border-fuchsia-400/40 bg-fuchsia-500/15 p-4 flex items-center gap-3.5 wrapped-rise-2">
              <ChampAvatar name={mayhem.signatureCombo.champion} size={48} />
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold tracking-widest uppercase text-fuchsia-200">SIGNATURE COMBO</div>
                <div className="font-bold text-base truncate">
                  {mayhem.signatureCombo.champion} + {mayhem.signatureCombo.augment.name}
                </div>
                <div className="text-xs text-white/75">
                  {mayhem.signatureCombo.games} games · {mayhem.signatureCombo.wins}W–{mayhem.signatureCombo.losses}L
                  {mayhem.signatureCombo.winRate != null ? ` (${mayhem.signatureCombo.winRate}% WR)` : ''}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 wrapped-rise-3">
            {mayhem.spellGames > 0 && (
              <StatTile
                label="Snowball %"
                value={<CountUp value={mayhem.snowballPct} suffix="%" />}
                sub={`${mayhem.snowballGames} / ${mayhem.spellGames} games`}
                accent="text-cyan-300"
              />
            )}
            {mayhem.spellGames > 0 && (() => {
              const barrierFirst = mayhem.barrierGames > mayhem.clarityGames
              return (
                <StatTile
                  label={mayhem.exhaustGames > 0 ? 'Exhaust Crimes' : (barrierFirst ? 'Barrier / Clarity' : 'Clarity / Barrier')}
                  value={<CountUp value={mayhem.exhaustGames > 0 ? mayhem.exhaustGames : mayhem.clarityGames + mayhem.barrierGames} />}
                  sub={
                    mayhem.exhaustGames > 0
                      ? 'straight to jail'
                      : barrierFirst
                        ? `${mayhem.barrierGames} Barrier · ${mayhem.clarityGames} Clarity`
                        : `${mayhem.clarityGames} Clarity · ${mayhem.barrierGames} Barrier`
                  }
                  accent="text-amber-300"
                />
              )
            })()}
            {mayhem.itemGames > 0 && (
              <StatTile
                label="Heartsteels"
                value={<CountUp value={mayhem.heartsteels} />}
                sub={`${mayhem.heartsteelPct}% of builds`}
                accent="text-rose-300"
              />
            )}
            {mayhem.itemGames > 0 && (
              <StatTile
                label={mayhem.goldenSpatulas > 0 ? 'Golden Spatulas' : 'Collectors'}
                value={<CountUp value={mayhem.goldenSpatulas > 0 ? mayhem.goldenSpatulas : mayhem.collectors} />}
                sub={mayhem.goldenSpatulas > 0 ? 'quest completed' : 'kill-steal tax'}
                accent="text-amber-200"
              />
            )}
          </div>
        </div>
      ),
    })
  }

  // 5. Peak Mayhem Moments
  if (peaks.killGames > 0 || peaks.pentakills.total > 0 || peaks.longestGame) {
    const assistLeads = Boolean(
      peaks.bestAssistGame &&
      (!peaks.bestKillGame || (peaks.bestAssistGame.assists >= 40 && peaks.bestAssistGame.assists >= peaks.bestKillGame.kills * 2.5)),
    )

    slides.push({
      id: 'peaks',
      shortLabel: 'Peak Moments',
      theme: 'orange',
      render: () => (
        <div className="space-y-5">
          <div className="wrapped-rise">
            <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-orange-300">HALL OF FAME & INFAMY</p>
            <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight leading-tight">
              {assistLeads ? (
                <><CountUp value={peaks.bestAssistGame.assists} /> assists in one game.</>
              ) : peaks.bestKillGame ? (
                <><CountUp value={peaks.bestKillGame.kills} /> kills in one game.</>
              ) : (
                <><CountUp value={peaks.pentakills.total} /> Pentakills in 2026.</>
              )}
            </h2>
            {assistLeads ? (
              <p className="mt-2 text-base text-white/75">
                On <b>{peaks.bestAssistGame.champion}</b> ({peaks.bestAssistGame.dateLabel}) going{' '}
                {peaks.bestAssistGame.kills}/{peaks.bestAssistGame.deaths}/{peaks.bestAssistGame.assists}. Certified teamfight enabler.
              </p>
            ) : peaks.bestKillGame && (
              <p className="mt-2 text-base text-white/75">
                On <b>{peaks.bestKillGame.champion}</b> ({peaks.bestKillGame.dateLabel})
                {peaks.bestKillGame.deaths != null ? ` going ${peaks.bestKillGame.kills}/${peaks.bestKillGame.deaths}/${peaks.bestKillGame.assists}` : ''}. Everybody else was an NPC.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 wrapped-rise-1">
            <StatTile label="Pentakills" value={<CountUp value={peaks.pentakills.total} />} sub={peaks.pentakills.highlights.map(h => h.champion).slice(0, 2).join(', ') || 'Next year for sure'} accent="text-fuchsia-300" />
            <StatTile
              label={assistLeads ? 'Total Assists' : 'Total Kills'}
              value={<CountUp value={assistLeads ? peaks.totalAssists : peaks.totalKills} />}
              sub={assistLeads ? `${peaks.totalKills.toLocaleString()} kills total` : (peaks.avgKills != null ? `${peaks.avgKills} avg / game` : 'Tracked games')}
              accent="text-orange-300"
            />
            <StatTile label="Average KDA" value={peaks.avgKda != null ? <CountUp value={peaks.avgKda} decimals={1} /> : '—'} sub={peaks.kdaGames ? `${peaks.totalAssists.toLocaleString()} assists` : 'Tracked games'} accent="text-emerald-300" />
          </div>

          <div className="grid sm:grid-cols-2 gap-3 wrapped-rise-2">
            {assistLeads ? (
              peaks.bestKillGame && (
                <div className="rounded-2xl border border-white/15 bg-white/[0.06] p-4 flex items-center gap-3">
                  <ChampAvatar name={peaks.bestKillGame.champion} size={44} />
                  <div>
                    <div className="text-[10px] font-bold tracking-widest uppercase text-orange-300">HIGHEST KILL GAME</div>
                    <div className="font-bold">{peaks.bestKillGame.kills} kills on {peaks.bestKillGame.champion}</div>
                    <div className="text-xs text-white/60">
                      {peaks.bestKillGame.deaths != null ? `${peaks.bestKillGame.kills}/${peaks.bestKillGame.deaths}/${peaks.bestKillGame.assists} · ` : ''}{peaks.bestKillGame.dateLabel}
                    </div>
                  </div>
                </div>
              )
            ) : (
              peaks.bestAssistGame && (
                <div className="rounded-2xl border border-white/15 bg-white/[0.06] p-4 flex items-center gap-3">
                  <ChampAvatar name={peaks.bestAssistGame.champion} size={44} />
                  <div>
                    <div className="text-[10px] font-bold tracking-widest uppercase text-emerald-300">MOST GENEROUS GAME</div>
                    <div className="font-bold">{peaks.bestAssistGame.assists} assists on {peaks.bestAssistGame.champion}</div>
                    <div className="text-xs text-white/60">{peaks.bestAssistGame.kills}/{peaks.bestAssistGame.deaths}/{peaks.bestAssistGame.assists} · {peaks.bestAssistGame.dateLabel}</div>
                  </div>
                </div>
              )
            )}
            {peaks.highestDeathGame && (
              <div className="rounded-2xl border border-red-400/30 bg-red-500/10 p-4 flex items-center gap-3">
                <ChampAvatar name={peaks.highestDeathGame.champion} size={44} />
                <div>
                  <div className="text-[10px] font-bold tracking-widest uppercase text-red-300">GREY SCREEN MARATHON</div>
                  <div className="font-bold">{peaks.highestDeathGame.deaths} deaths on {peaks.highestDeathGame.champion}</div>
                  <div className="text-xs text-white/60">
                    {peaks.highestDeathGame.kills}/{peaks.highestDeathGame.deaths}/{peaks.highestDeathGame.assists} · {peaks.highestDeathGame.won ? 'Still won somehow' : peaks.highestDeathGame.dateLabel}
                  </div>
                </div>
              </div>
            )}
            {peaks.longestGame && (
              <div className="rounded-2xl border border-white/15 bg-white/[0.06] p-4">
                <div className="text-[10px] font-bold tracking-widest uppercase text-white/55">LONGEST BLOODBATH</div>
                <div className="mt-1 text-2xl font-black tabular-nums">{peaks.longestGame.timeLabel}</div>
                <div className="text-xs text-white/65">{peaks.longestGame.champion} · {peaks.longestGame.dateLabel}</div>
              </div>
            )}
            {peaks.shortestStomp && (
              <div className="rounded-2xl border border-white/15 bg-white/[0.06] p-4">
                <div className="text-[10px] font-bold tracking-widest uppercase text-emerald-300">FASTEST STOMP (WIN)</div>
                <div className="mt-1 text-2xl font-black tabular-nums text-emerald-300">{peaks.shortestStomp.timeLabel}</div>
                <div className="text-xs text-white/65">{peaks.shortestStomp.champion} · {peaks.shortestStomp.dateLabel}</div>
              </div>
            )}
          </div>
        </div>
      ),
    })
  }

  // 6. Your Squad & Stack Life (Biggest Recurring Squad + Most Played Stack!)
  if (squad.biggestRecurringSquad || squad.mostPlayedStack) {
    const big = squad.biggestRecurringSquad
    const top = squad.mostPlayedStack
    const sameStack = big && top && big.members.join('|') === top.members.join('|')
    const hasHungTwink = [...(big?.members || []), ...(top?.members || [])]
      .some(m => String(m || '').normalize('NFKC').replace(/\s*#\s*/, '#').trim().toLowerCase() === 'hung twink#juicy')
    const bigRoast = big?.completed >= 5 && big.winRate <= 30
      ? `${big.wins}W–${big.losses}L (${big.winRate}% WR). Maybe the ${big.size}-stack comms are the problem.`
      : big?.completed >= 5 && big.winRate >= 60
        ? `${big.wins}W–${big.losses}L (${big.winRate}% WR). Certified menace lobby.`
        : big
          ? `Your biggest recurring crew ran ${big.games} games together.`
          : ''

    slides.push({
      id: 'stacks',
      shortLabel: 'Your Squad',
      theme: 'emerald',
      render: () => (
        <div className="space-y-5">
          <div className="wrapped-rise">
            <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-emerald-300">STACK LIFE · WHO YOU RAN WITH</p>
            <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight leading-tight">
              {hasHungTwink
                ? <>Izzy <span className="text-emerald-300">squaded up?</span></>
                : big
                  ? <>Your biggest squad was a <span className="text-emerald-300">{big.size}-stack.</span></>
                  : <>You found your crew.</>}
            </h2>
            {bigRoast && <p className="mt-2 text-base text-white/75">{bigRoast}</p>}
          </div>

          {/* Stack size distribution bar */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 wrapped-rise-1">
            {[1, 2, 3, 4, 5].map(size => {
              const bucket = squad.stackSizeBreakdown[size] || { games: 0, completed: 0, wins: 0, losses: 0, winRate: null }
              const labels = { 1: 'Solo', 2: 'Duo', 3: 'Trio', 4: '4-Stack', 5: '5-Stack' }
              return (
                <div key={size} className="rounded-xl border border-white/15 bg-white/[0.06] p-2.5 text-center">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/55 whitespace-nowrap">{labels[size]}</div>
                  <div className="mt-1 text-xl sm:text-2xl font-black tabular-nums">{bucket.games}</div>
                  <div className="text-[10px] text-white/60 whitespace-nowrap">
                    {bucket.winRate != null
                      ? `${bucket.winRate}% (${bucket.wins}–${bucket.losses})`
                      : '—'}
                  </div>
                </div>
              )
            })}
          </div>

          {big && (
            <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-4 wrapped-rise-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-emerald-300">
                  BIGGEST RECURRING SQUAD ({big.size}-STACK)
                </span>
                <span className="text-xs font-bold text-white/85 whitespace-nowrap">
                  {big.games} games{big.completed > 0 ? ` · ${big.wins}W–${big.losses}L (${big.winRate}%${big.completed < big.games ? ` of ${big.completed} w/ W-L` : ''})` : ''}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {big.members.map(member => (
                  <PlayerPill key={member} name={member} highlight={shortName(member) === shortName(player.riotId)} />
                ))}
              </div>
            </div>
          )}

          {top && !sameStack && (
            <div className="rounded-2xl border border-white/15 bg-white/[0.06] p-4 wrapped-rise-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-white/60">
                  MOST-PLAYED EXACT CREW ({top.size}-STACK)
                </span>
                <span className="text-xs font-bold text-white/85 whitespace-nowrap">
                  {top.games} games{top.completed > 0 ? ` · ${top.wins}W–${top.losses}L (${top.winRate}%${top.completed < top.games ? ` of ${top.completed} w/ W-L` : ''})` : ''}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {top.members.map(member => (
                  <PlayerPill key={member} name={member} highlight={shortName(member) === shortName(player.riotId)} />
                ))}
              </div>
            </div>
          )}
        </div>
      ),
    })
  }

  // 7. Ride-or-Die, Lucky Charm, Cursed Duo, Lobby Liability
  if (squad.rideOrDie) {
    slides.push({
      id: 'teammates',
      shortLabel: 'Teammates',
      theme: 'cyan',
      render: () => (
        <div className="space-y-5">
          <div className="wrapped-rise">
            <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-cyan-300">RIDE-OR-DIE & CURSED DUOS</p>
            <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight leading-tight">
              You and <span className="text-cyan-300">{shortName(squad.rideOrDie.name)}</span><br />
              were inseparable.
            </h2>
            <p className="mt-2 text-base text-white/75">
              {squad.rideOrDie.games} games on the same team
              {squad.rideOrDie.completed > 0
                ? ` (${squad.rideOrDie.wins}W–${squad.rideOrDie.losses}L${squad.rideOrDie.completed < squad.rideOrDie.games ? ` in ${squad.rideOrDie.completed} tracked` : ''}, ${squad.rideOrDie.winRate}% WR).`
                : '.'}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 wrapped-rise-2">
            {squad.luckyCharm && (
              <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4">
                <div className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-emerald-300">LUCKY CHARM</div>
                <Link to={wrappedPlayerLink(squad.luckyCharm.name)} className="mt-1.5 block text-2xl font-black hover:underline truncate">
                  {squad.luckyCharm.name}
                </Link>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-black text-emerald-300 tabular-nums">{squad.luckyCharm.winRate}%</span>
                  <span className="text-xs text-white/70">{squad.luckyCharm.wins}W–{squad.luckyCharm.losses}L together</span>
                </div>
              </div>
            )}

            {squad.cursedDuo && (
              <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-4">
                <div className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-red-300">CURSED DUO</div>
                <Link to={wrappedPlayerLink(squad.cursedDuo.name)} className="mt-1.5 block text-2xl font-black hover:underline truncate">
                  {squad.cursedDuo.name}
                </Link>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-black text-red-300 tabular-nums"><CountUp value={squad.cursedDuo.winRate} suffix="%" /></span>
                  <span className="text-xs text-white/70">
                    {squad.cursedDuo.wins}W–{squad.cursedDuo.losses}L. {squad.cursedDuo.winRate >= 50 ? 'Still winning, somehow your worst duo.' : 'Try opposite shifts.'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {squad.lobbyLiability && (
            <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 flex items-center justify-between gap-4 wrapped-rise-3">
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-amber-300">THE LOBBY LIABILITY</div>
                <Link to={wrappedPlayerLink(squad.lobbyLiability.name)} className="mt-1 block text-xl font-black hover:underline truncate">
                  {squad.lobbyLiability.name}
                </Link>
                <p className="text-xs text-white/70 mt-0.5">
                  Highest First-Death rate among your teammates — died first {squad.lobbyLiability.firstDeaths} times in {squad.lobbyLiability.games} games together.
                </p>
              </div>
              <div className="text-3xl font-black text-amber-300 tabular-nums shrink-0">
                {squad.lobbyLiability.fdRate}%
              </div>
            </div>
          )}
        </div>
      ),
    })
  }

  // 8. 2026 Archetype
  slides.push({
    id: 'archetype',
    shortLabel: 'Archetype',
    theme: archetype.accent || 'crimson',
    render: () => (
      <div className="text-center space-y-6 py-4">
        <p className="text-xs font-extrabold tracking-[0.28em] uppercase text-white/65 wrapped-rise">YOUR 2026 FIRST BLOOD ARCHETYPE</p>
        <div className="relative overflow-hidden wrapped-pop mx-auto max-w-xl rounded-3xl border border-white/25 bg-white/[0.08] p-8 sm:p-10 backdrop-blur-md shadow-2xl">
          <div className="pointer-events-none absolute inset-0 wrapped-shimmer opacity-50" />
          <div className="relative z-10">
            <div className="inline-flex rounded-full border border-white/20 bg-white/10 px-4 py-1 text-[11px] font-bold tracking-widest uppercase text-white/85">
              {player.riotId}
            </div>
            <h2 className="mt-5 text-4xl sm:text-6xl font-black tracking-tight leading-[1.03]">
              {archetype.title}
            </h2>
            <p className="mt-3 text-lg font-semibold text-white/80">{archetype.tagline}</p>
            <p className="mt-5 text-sm sm:text-base text-white/75 leading-relaxed">{archetype.roast}</p>
          </div>
        </div>
      </div>
    ),
  })

  // 9. Discord Share Receipt
  slides.push({
    id: 'share',
    shortLabel: 'Share Card',
    theme: 'crimson',
    render: () => (
      <div className="space-y-5">
        <div className="relative overflow-hidden rounded-3xl border border-white/20 bg-[#0d0d16]/95 p-6 shadow-2xl wrapped-pop" data-no-advance>
          <div className="pointer-events-none absolute inset-0 wrapped-shimmer opacity-35" />
          <div className="relative z-10">
          <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <div className="text-[10px] font-extrabold tracking-[0.22em] uppercase text-rose-400">
                FIRST BLOOD WRAPPED · 2026
              </div>
              <h2 className="mt-1 text-2xl sm:text-3xl font-black">{player.riotId}</h2>
              <div className="mt-1 text-xs font-bold text-rose-300">{archetype.title}</div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-black tabular-nums">{volume.games}</div>
              <div className="text-[10px] uppercase tracking-wider text-white/55">Games</div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-white/50">Win Rate</div>
              <div className="text-xl font-black">{volume.winRate != null ? `${volume.winRate}%` : '—'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-white/50">First Bloods</div>
              <div className="text-xl font-black text-rose-400">{firstBlood.firstBloods}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-white/50">First Deaths</div>
              <div className="text-xl font-black text-amber-300">{firstBlood.firstDeaths}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-white/50">Hours</div>
              <div className="text-xl font-black">~{volume.estimatedHours}h</div>
            </div>
          </div>

          <div className="space-y-2 border-t border-white/10 pt-4 text-xs">
            {champions.topChampions[0] && (
              <div className="flex justify-between gap-3">
                <span className="text-white/55">#1 Champion</span>
                <span className="font-bold text-right">{champions.topChampions[0].name} ({champions.topChampions[0].games}g)</span>
              </div>
            )}
            {squad.rideOrDie && (
              <div className="flex justify-between gap-3">
                <span className="text-white/55">Ride-or-Die</span>
                <span className="font-bold text-right">{shortName(squad.rideOrDie.name)} ({squad.rideOrDie.games}g)</span>
              </div>
            )}
            {squad.biggestRecurringSquad && (
              <div className="flex justify-between gap-3">
                <span className="text-white/55">Biggest Squad ({squad.biggestRecurringSquad.size}-Stack)</span>
                <span className="font-bold text-right truncate max-w-[65%]">
                  {squad.biggestRecurringSquad.members.map(shortName).join(', ')}
                </span>
              </div>
            )}
            {peaks.bestKillGame && (
              <div className="flex justify-between gap-3">
                <span className="text-white/55">Pop-Off Record</span>
                <span className="font-bold text-right">{peaks.bestKillGame.kills} kills ({peaks.bestKillGame.champion})</span>
              </div>
            )}
          </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 wrapped-rise-2" data-no-advance>
          <button
            type="button"
            onClick={onCopyImage}
            className="rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-extrabold px-6 py-3 text-sm transition-colors shadow-lg shadow-rose-500/25"
          >
            {imageStatus === 'copied' ? 'Copied PNG! Paste in Discord' : imageStatus === 'error' ? 'Use Download PNG →' : 'Copy PNG for Discord'}
          </button>
          <button
            type="button"
            onClick={() => downloadPlayerWrappedCard(data)}
            className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-white font-bold px-5 py-3 text-sm transition-colors"
          >
            Download PNG
          </button>
          <button
            type="button"
            onClick={onCopyLink}
            className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-white font-bold px-5 py-3 text-sm transition-colors"
          >
            {copied ? 'Link Copied!' : 'Copy Link'}
          </button>
          <Link
            to="/first-blood/wrapped/2026/squad"
            className="rounded-xl border border-white/20 bg-white/5 hover:bg-white/15 text-white font-bold px-5 py-3 text-sm transition-colors"
          >
            Watch Squad Wrapped →
          </Link>
        </div>
      </div>
    ),
  })

  return slides
}

function buildSquadSlides(data, { onCopyLink, copied, onCopyImage, imageStatus }) {
  const { overview, squads, executioners, hallOfShame, popOffs, meta, superlatives } = data
  const slides = []

  // 1. Year in Numbers
  slides.push({
    id: 'squad-overview',
    shortLabel: '2026 Recap',
    theme: 'crimson',
    render: () => (
      <div className="space-y-6">
        <div className="wrapped-rise">
          <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-rose-300">THE 2026 FIRST BLOOD AWARDS</p>
          <h1 className="mt-2 text-4xl sm:text-6xl font-black tracking-tight leading-[1.02]">
            <CountUp value={overview.totalMatches} /> games of<br />
            <span className="text-rose-400">ARAM: Mayhem.</span>
          </h1>
          <p className="mt-3 text-base sm:text-lg text-white/75">
            ~{overview.estimatedHours} hours on the bridge, {overview.uniquePlayers.toLocaleString()} players encountered,
            and {overview.busiestDay ? `${overview.busiestDay.games} games on ${overview.busiestDay.dateLabel} alone.` : 'zero chill.'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 wrapped-rise-2">
          <StatTile label="Recorded Games" value={<CountUp value={overview.totalMatches} />} sub={`${overview.regularCount} regulars`} accent="text-rose-300" />
          <StatTile label="Pentakills" value={<CountUp value={overview.totalPentakills} />} sub="witnessed in 2026" accent="text-fuchsia-300" />
          <StatTile label="Peak Hour" value={overview.peakHour.label} sub={`${overview.peakHour.games} games started`} />
          <StatTile label="Busiest Month" value={overview.busiestMonth?.label || '—'} sub={`${overview.busiestMonth?.games || 0} games`} accent="text-amber-300" />
        </div>
      </div>
    ),
  })

  // 2. Biggest Recurring Squad & Top Stacks
  if (squads.biggestRecurringSquad || squads.topSquads.length) {
    const big = squads.biggestRecurringSquad
    const bigRoast = big?.completed >= 5 && big.winRate <= 30
      ? `${big.wins}W–${big.losses}L (${big.winRate}% WR). Iconic squad, catastrophic win rate.`
      : big?.completed >= 5 && big.winRate >= 60
        ? `${big.wins}W–${big.losses}L (${big.winRate}% WR). Nobody wanted to queue into this stack.`
        : `The biggest squad that kept running it back.`

    slides.push({
      id: 'squad-stacks',
      shortLabel: 'Squad of 2026',
      theme: 'emerald',
      render: () => (
        <div className="space-y-5">
          <div className="wrapped-rise">
            <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-emerald-300">SQUAD OF THE YEAR</p>
            <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight leading-tight">
              {big ? <>The {big.size}-Stack That<br /><span className="text-emerald-300">Refused to Disband.</span></> : 'Top Crews of 2026'}
            </h2>
            <p className="mt-2 text-base text-white/75">{bigRoast}</p>
          </div>

          {big && (
            <div className="rounded-2xl border border-emerald-400/45 bg-emerald-500/15 p-5 wrapped-rise-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold tracking-[0.2em] uppercase text-emerald-200">
                  BIGGEST RECURRING SQUAD · {big.size}-STACK
                </span>
                <span className="text-sm font-black">
                  {big.games} games{big.completed > 0 ? ` · ${big.wins}W–${big.losses}L (${big.winRate}%)` : ''}
                </span>
              </div>
              <div className="mt-3.5 flex flex-wrap gap-2">
                {big.members.map(m => <PlayerPill key={m} name={m} highlight />)}
              </div>
            </div>
          )}

          {squads.topSquads.length > 1 && (
            <div className="space-y-2 wrapped-rise-2">
              <div className="text-[10px] font-bold tracking-[0.18em] uppercase text-white/55">MOST-ACTIVE EXACT STACKS</div>
              {squads.topSquads.slice(0, 4).map((stack, i) => (
                <div key={stack.members.join('|')} className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      #{i + 1} · {stack.size}-STACK
                    </div>
                    <div className="text-xs sm:text-sm font-semibold text-white/90 truncate mt-0.5">
                      {stack.members.map(shortName).join(' · ')}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-black tabular-nums">{stack.games}g</div>
                    <div className="text-[11px] text-white/60">
                      {stack.winRate != null ? `${stack.winRate}% WR` : '—'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ),
    })
  }

  // 3. Inseparable, Dream Team & Cursed Duos
  if (squads.inseparableDuo) {
    slides.push({
      id: 'squad-duos',
      shortLabel: 'Duos',
      theme: 'cyan',
      render: () => (
        <div className="space-y-5">
          <div className="wrapped-rise">
            <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-cyan-300">DUO AWARDS</p>
            <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight leading-tight">
              {shortName(squads.inseparableDuo.players[0])} &amp; {shortName(squads.inseparableDuo.players[1])}<br />
              <span className="text-cyan-300">{squads.inseparableDuo.games} games together.</span>
            </h2>
            <p className="mt-2 text-base text-white/75">
              Official Inseparable Duo of 2026 ({squads.inseparableDuo.wins}W–{squads.inseparableDuo.losses}L · {squads.inseparableDuo.winRate ?? '—'}% WR).
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 wrapped-rise-2">
            {squads.dreamTeamDuo && (
              <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-5">
                <div className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-emerald-300">DREAM TEAM DUO</div>
                <div className="mt-2 text-xl font-black">
                  {squads.dreamTeamDuo.players.map(shortName).join(' + ')}
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-4xl font-black text-emerald-300 tabular-nums">{squads.dreamTeamDuo.winRate}%</span>
                  <span className="text-xs text-white/70">{squads.dreamTeamDuo.wins}W–{squads.dreamTeamDuo.losses}L</span>
                </div>
                <p className="mt-2 text-xs text-white/65">Actually unfair when queued together.</p>
              </div>
            )}

            {squads.cursedDuo && (
              <div className="rounded-2xl border border-red-400/40 bg-red-500/10 p-5">
                <div className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-red-300">MOST CURSED DUO</div>
                <div className="mt-2 text-xl font-black">
                  {squads.cursedDuo.players.map(shortName).join(' + ')}
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-4xl font-black text-red-300 tabular-nums">{squads.cursedDuo.winRate}%</span>
                  <span className="text-xs text-white/70">{squads.cursedDuo.wins}W–{squads.cursedDuo.losses}L</span>
                </div>
                <p className="mt-2 text-xs text-white/65">Please stop accepting each other's lobby invites.</p>
              </div>
            )}
          </div>
        </div>
      ),
    })
  }

  // 4. The Executioners
  slides.push({
    id: 'squad-executioners',
    shortLabel: 'Executioners',
    theme: 'crimson',
    render: () => (
      <div className="space-y-5">
        <div className="wrapped-rise">
          <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-rose-400">THE EXECUTIONERS</p>
          <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight">
            {executioners.topFirstBloods[0]
              ? <>{shortName(executioners.topFirstBloods[0].name)} drew first blood <span className="text-rose-400">{executioners.topFirstBloods[0].firstBloods} times.</span></>
              : 'First Blood Leaders'}
          </h2>
        </div>

        <ol className="space-y-2 wrapped-rise-1">
          {executioners.topFirstBloods.map((p, i) => (
            <li key={p.name} className="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-6 text-sm font-black text-rose-400">#{i + 1}</span>
                <Link to={wrappedPlayerLink(p.name)} className="font-bold hover:underline truncate">{p.name}</Link>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <span className="text-lg font-black text-rose-300">{p.firstBloods}</span>
                <span className="text-xs text-white/60 ml-2">({p.rate}% in {p.games}g)</span>
              </div>
            </li>
          ))}
        </ol>

        {executioners.fastestFirstBlood && (
          <div className="rounded-2xl border border-rose-400/40 bg-rose-500/15 p-4 flex items-center justify-between gap-4 wrapped-rise-2">
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-rose-200">FASTEST FIRST BLOOD OF 2026</div>
              <div className="mt-1 text-base sm:text-lg font-bold">
                {shortName(executioners.fastestFirstBlood.killer)} ({executioners.fastestFirstBlood.killerChampion || '—'}) deleted {shortName(executioners.fastestFirstBlood.victim)}
              </div>
              <div className="text-xs text-white/65">{executioners.fastestFirstBlood.dateLabel}</div>
            </div>
            <div className="text-3xl sm:text-4xl font-black text-rose-300 tabular-nums shrink-0">
              {executioners.fastestFirstBlood.timeLabel}
            </div>
          </div>
        )}
      </div>
    ),
  })

  // 5. First-Death Hall of Shame
  slides.push({
    id: 'squad-shame',
    shortLabel: 'Hall of Shame',
    theme: 'red',
    render: () => (
      <div className="space-y-5">
        <div className="wrapped-rise">
          <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-amber-300">FIRST-DEATH HALL OF SHAME</p>
          <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight">
            {hallOfShame.topFirstDeaths[0]
              ? <>{shortName(hallOfShame.topFirstDeaths[0].name)} was a <span className="text-red-400">walking 400g bounty.</span></>
              : 'Who Gets Caught First?'}
          </h2>
          <p className="mt-2 text-sm sm:text-base text-white/75">
            Ranked by sample-adjusted First-Death rate among regulars. Don't shoot the messenger.
          </p>
        </div>

        <ol className="space-y-2 wrapped-rise-1">
          {hallOfShame.topFirstDeaths.map((p, i) => (
            <li key={p.name} className="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-6 text-sm font-black text-red-400">#{i + 1}</span>
                <Link to={wrappedPlayerLink(p.name)} className="font-bold hover:underline truncate">{p.name}</Link>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <span className="text-lg font-black text-red-300">{p.rate}%</span>
                <span className="text-xs text-white/60 ml-2">({p.firstDeaths} in {p.games}g)</span>
              </div>
            </li>
          ))}
        </ol>

        {hallOfShame.pacifistLobby && (
          <div className="rounded-2xl border border-white/15 bg-white/[0.06] p-4 flex items-center justify-between gap-4 wrapped-rise-2">
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-white/55">MOST PACIFIST GAME OF 2026</div>
              <div className="mt-1 text-sm sm:text-base font-bold">
                Nobody died until {hallOfShame.pacifistLobby.timeLabel} — {shortName(hallOfShame.pacifistLobby.killer)} finally broke the peace treaty on {shortName(hallOfShame.pacifistLobby.victim)}.
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-amber-200 tabular-nums shrink-0">
              {hallOfShame.pacifistLobby.timeLabel}
            </div>
          </div>
        )}
      </div>
    ),
  })

  // 6. Pentakill & Pop-Off Crown
  slides.push({
    id: 'squad-popoffs',
    shortLabel: 'Pop-Offs',
    theme: 'fuchsia',
    render: () => (
      <div className="space-y-5">
        <div className="wrapped-rise">
          <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-fuchsia-300">PENTAKILLS & SINGLE-GAME RECORDS</p>
          <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight">
            {popOffs.pentakillLeaders[0]
              ? <>{shortName(popOffs.pentakillLeaders[0].name)} dropped <span className="text-fuchsia-300">{popOffs.pentakillLeaders[0].pentakills} Pentakills.</span></>
              : 'Peak Mayhem Performances'}
          </h2>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 wrapped-rise-1">
          {popOffs.killRecord && (
            <div className="rounded-2xl border border-fuchsia-400/40 bg-fuchsia-500/15 p-4">
              <div className="text-[10px] font-extrabold tracking-widest uppercase text-fuchsia-200">KILL RECORD</div>
              <div className="mt-2 text-4xl font-black tabular-nums">{popOffs.killRecord.kills}</div>
              <Link to={wrappedPlayerLink(popOffs.killRecord.player)} className="mt-1 block font-bold text-sm hover:underline truncate">
                {shortName(popOffs.killRecord.player)}
              </Link>
              <div className="text-xs text-white/65">{popOffs.killRecord.champion} · {popOffs.killRecord.dateLabel}</div>
            </div>
          )}
          {popOffs.assistRecord && (
            <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4">
              <div className="text-[10px] font-extrabold tracking-widest uppercase text-emerald-200">ASSIST RECORD</div>
              <div className="mt-2 text-4xl font-black tabular-nums text-emerald-300">{popOffs.assistRecord.assists}</div>
              <Link to={wrappedPlayerLink(popOffs.assistRecord.player)} className="mt-1 block font-bold text-sm hover:underline truncate">
                {shortName(popOffs.assistRecord.player)}
              </Link>
              <div className="text-xs text-white/65">{popOffs.assistRecord.champion} · {popOffs.assistRecord.dateLabel}</div>
            </div>
          )}
          {popOffs.deathRecord && (
            <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-4">
              <div className="text-[10px] font-extrabold tracking-widest uppercase text-red-200">DEATH RECORD</div>
              <div className="mt-2 text-4xl font-black tabular-nums text-red-300">{popOffs.deathRecord.deaths}</div>
              <Link to={wrappedPlayerLink(popOffs.deathRecord.player)} className="mt-1 block font-bold text-sm hover:underline truncate">
                {shortName(popOffs.deathRecord.player)}
              </Link>
              <div className="text-xs text-white/65">{popOffs.deathRecord.champion} · {popOffs.deathRecord.dateLabel}</div>
            </div>
          )}
        </div>

        {popOffs.pentakillLeaders.length > 0 && (
          <div className="rounded-2xl border border-white/15 bg-white/[0.06] p-4 wrapped-rise-2">
            <div className="text-[10px] font-bold tracking-[0.18em] uppercase text-white/55 mb-2.5">PENTAKILL LEADERBOARD</div>
            <div className="flex flex-wrap gap-2">
              {popOffs.pentakillLeaders.map(p => (
                <PlayerPill key={p.name} name={p.name} sub={`${p.pentakills}× Penta`} highlight />
              ))}
            </div>
          </div>
        )}
      </div>
    ),
  })

  // 7. Server Meta & Build Crimes
  slides.push({
    id: 'squad-meta',
    shortLabel: 'Meta & Crimes',
    theme: 'amber',
    render: () => (
      <div className="space-y-5">
        <div className="wrapped-rise">
          <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-amber-300">SERVER META & BUILD CRIMES</p>
          <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight">
            What the squad couldn't stop picking.
          </h2>
        </div>

        {meta.mostPlayedChampions.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 wrapped-rise-1">
            {meta.mostPlayedChampions.map(c => (
              <div key={c.name} className="rounded-xl border border-white/15 bg-white/[0.06] p-3 flex flex-col items-center text-center">
                <ChampAvatar name={c.name} size={46} />
                <div className="mt-2 font-bold text-xs truncate w-full">{c.name}</div>
                <div className="text-[11px] text-white/60">{c.games}g · {c.winRate != null ? `${c.winRate}%` : '—'}</div>
              </div>
            ))}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3 wrapped-rise-2">
          {meta.heartsteelAddicts.length > 0 && (
            <div className="rounded-2xl border border-rose-400/35 bg-rose-500/10 p-4">
              <div className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-rose-300">HEARTSTEEL CLANG ADDICTS</div>
              <ul className="mt-2.5 space-y-1.5 text-sm">
                {meta.heartsteelAddicts.map(p => (
                  <li key={p.name} className="flex justify-between gap-2">
                    <Link to={wrappedPlayerLink(p.name)} className="font-bold hover:underline truncate">{shortName(p.name)}</Link>
                    <span className="tabular-nums text-rose-200 font-bold">{p.count} builds ({p.pct}%)</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(meta.clarityOffenders.length > 0 || meta.spatulaAddicts.length > 0) && (
            <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4">
              <div className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-amber-300">
                {meta.clarityOffenders.length > 0 ? 'CLARITY COPIUM OFFENDERS' : 'GOLDEN SPATULA COLLECTORS'}
              </div>
              <ul className="mt-2.5 space-y-1.5 text-sm">
                {(meta.clarityOffenders.length > 0 ? meta.clarityOffenders : meta.spatulaAddicts).map(p => (
                  <li key={p.name} className="flex justify-between gap-2">
                    <Link to={wrappedPlayerLink(p.name)} className="font-bold hover:underline truncate">{shortName(p.name)}</Link>
                    <span className="tabular-nums text-amber-200 font-bold">
                      {p.pct != null ? `${p.count}× (${p.pct}%)` : `${p.count}×`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {meta.mostPickedAugments.length > 0 && (
          <div className="grid sm:grid-cols-2 gap-2 wrapped-rise-3">
            {meta.mostPickedAugments.map(aug => (
              <div key={aug.id} className={`flex items-center gap-3 rounded-xl border p-2.5 ${RARITY_STYLES[aug.rarity] || RARITY_STYLES.kUnknown}`}>
                <AugmentIcon id={aug.id} name={aug.name} />
                <div className="min-w-0">
                  <div className="font-bold text-xs truncate">{aug.name}</div>
                  <div className="text-[10px] opacity-75">{aug.games} picks{aug.winRate != null ? ` · ${aug.winRate}% WR` : ''}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    ),
  })

  // 8. Superlatives Wall
  const awards = [
    superlatives.biggestGrinder && { label: 'BIGGEST GRINDER', name: superlatives.biggestGrinder.name, stat: `${superlatives.biggestGrinder.games} games`, quip: 'Practically lives on the Howling Abyss' },
    superlatives.winRateKing && { label: 'CARRY OF THE YEAR', name: superlatives.winRateKing.name, stat: `${superlatives.winRateKing.winRate}% WR`, quip: `${superlatives.winRateKing.wins} wins in ${superlatives.winRateKing.games} completed games` },
    superlatives.nightOwl && { label: 'CERTIFIED NIGHT OWL', name: superlatives.nightOwl.name, stat: `${superlatives.nightOwl.pct}% late night`, quip: `${superlatives.nightOwl.lateNightGames} games between 12 AM–5 AM PT` },
    superlatives.theGhost && { label: 'THE ABYSSAL GHOST', name: superlatives.theGhost.name, stat: `${superlatives.theGhost.bystanderPct}% uninvolved`, quip: 'Never first blood, never first death' },
    superlatives.clutchFactor && { label: 'SNOWBALL CLOSER', name: superlatives.clutchFactor.name, stat: `${superlatives.clutchFactor.winRate}% WR after FB`, quip: 'Gets First Blood, closes the game' },
    superlatives.snowballLoyalist && { label: 'SNOWBALL LOYALIST', name: superlatives.snowballLoyalist.name, stat: `${superlatives.snowballLoyalist.pct}% Mark`, quip: 'Respects the sacred ARAM law' },
  ].filter(Boolean)

  slides.push({
    id: 'squad-superlatives',
    shortLabel: 'Superlatives',
    theme: 'violet',
    render: () => (
      <div className="space-y-5">
        <div className="wrapped-rise">
          <p className="text-xs font-extrabold tracking-[0.24em] uppercase text-violet-300">YEARBOOK SUPERLATIVES</p>
          <h2 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight">Class of 2026.</h2>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 wrapped-rise-1">
          {awards.map(a => (
            <div key={a.label} className="rounded-2xl border border-white/15 bg-white/[0.06] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold tracking-[0.18em] uppercase text-violet-300">{a.label}</span>
                <span className="text-xs font-black text-white/90 tabular-nums">{a.stat}</span>
              </div>
              <Link to={wrappedPlayerLink(a.name)} className="mt-1.5 block text-lg font-black hover:underline truncate">
                {a.name}
              </Link>
              <p className="mt-0.5 text-xs text-white/65">{a.quip}</p>
            </div>
          ))}
        </div>
      </div>
    ),
  })

  // 9. Shareable Squad Poster
  slides.push({
    id: 'squad-share',
    shortLabel: 'Share Poster',
    theme: 'crimson',
    render: () => (
      <div className="space-y-5">
        <div className="relative overflow-hidden rounded-3xl border border-white/20 bg-[#0d0d16]/95 p-6 shadow-2xl wrapped-pop" data-no-advance>
          <div className="pointer-events-none absolute inset-0 wrapped-shimmer opacity-35" />
          <div className="relative z-10">
          <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <div className="text-[10px] font-extrabold tracking-[0.22em] uppercase text-rose-400">
                THE 2026 FIRST BLOOD AWARDS
              </div>
              <h2 className="mt-1 text-2xl sm:text-3xl font-black">Squad Wrapped 2026</h2>
            </div>
            <div className="text-right">
              <div className="text-2xl font-black tabular-nums">{overview.totalMatches}</div>
              <div className="text-[10px] uppercase tracking-wider text-white/55">Mayhem Games</div>
            </div>
          </div>

          <div className="space-y-2.5 mt-4 text-xs">
            {squads.biggestRecurringSquad && (
              <div className="flex justify-between gap-3">
                <span className="text-white/55">Biggest Squad ({squads.biggestRecurringSquad.size}-Stack)</span>
                <span className="font-bold text-right truncate max-w-[60%]">
                  {squads.biggestRecurringSquad.members.map(shortName).join(', ')} ({squads.biggestRecurringSquad.games}g)
                </span>
              </div>
            )}
            {squads.inseparableDuo && (
              <div className="flex justify-between gap-3">
                <span className="text-white/55">Inseparable Duo</span>
                <span className="font-bold text-right">
                  {squads.inseparableDuo.players.map(shortName).join(' + ')} ({squads.inseparableDuo.games}g)
                </span>
              </div>
            )}
            {executioners.topFirstBloods[0] && (
              <div className="flex justify-between gap-3">
                <span className="text-white/55">#1 Executioner</span>
                <span className="font-bold text-rose-300 text-right">
                  {shortName(executioners.topFirstBloods[0].name)} ({executioners.topFirstBloods[0].firstBloods} FB)
                </span>
              </div>
            )}
            {hallOfShame.topFirstDeaths[0] && (
              <div className="flex justify-between gap-3">
                <span className="text-white/55">#1 First-Death Magnet</span>
                <span className="font-bold text-amber-300 text-right">
                  {shortName(hallOfShame.topFirstDeaths[0].name)} ({hallOfShame.topFirstDeaths[0].rate}%)
                </span>
              </div>
            )}
            {popOffs.killRecord && (
              <div className="flex justify-between gap-3">
                <span className="text-white/55">Kill Record</span>
                <span className="font-bold text-right">
                  {popOffs.killRecord.kills} kills — {shortName(popOffs.killRecord.player)} ({popOffs.killRecord.champion})
                </span>
              </div>
            )}
          </div>

          {overview.regularRoster?.length > 0 && (
            <div className="mt-5 pt-4 border-t border-white/10">
              <div className="text-[10px] font-bold tracking-[0.18em] uppercase text-white/50 mb-2">JUMP TO A PERSONAL WRAPPED</div>
              <div className="flex flex-wrap gap-1.5">
                {overview.regularRoster.slice(0, 8).map(p => (
                  <PlayerPill key={p.name} name={p.name} sub={`${p.games}g`} />
                ))}
              </div>
            </div>
          )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 wrapped-rise-2" data-no-advance>
          <button
            type="button"
            onClick={onCopyImage}
            className="rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-extrabold px-6 py-3 text-sm transition-colors shadow-lg shadow-rose-500/25"
          >
            {imageStatus === 'copied' ? 'Copied PNG! Paste in Discord' : imageStatus === 'error' ? 'Use Download PNG →' : 'Copy Poster PNG'}
          </button>
          <button
            type="button"
            onClick={() => downloadSquadWrappedCard(data)}
            className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-white font-bold px-5 py-3 text-sm transition-colors"
          >
            Download PNG
          </button>
          <button
            type="button"
            onClick={onCopyLink}
            className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-white font-bold px-5 py-3 text-sm transition-colors"
          >
            {copied ? 'Link Copied!' : 'Copy Link'}
          </button>
          <Link
            to="/first-blood/wrapped/2026"
            className="rounded-xl border border-white/20 bg-white/5 hover:bg-white/15 text-white font-bold px-5 py-3 text-sm transition-colors"
          >
            Wrapped Hub
          </Link>
        </div>
      </div>
    ),
  })

  return slides
}

async function fetchWrappedJson(url) {
  const response = await fetch(url)
  const text = await response.text()
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error(`2026 Wrapped service temporarily unavailable (${response.status || 'no response'})`)
  }
  if (!response.ok) throw new Error(parsed.error || `Could not load 2026 Wrapped (${response.status})`)
  return parsed
}

export default function FirstBloodWrapped({ view = 'hub' }) {
  const { gameName } = useParams()
  const [query] = useSearchParams()
  const navigate = useNavigate()

  const decodedName = gameName ? decodeURIComponent(gameName) : ''
  const queryTag = query.get('tag') || ''

  const [nameInput, setNameInput] = useState(decodedName)
  const [tagInput, setTagInput] = useState(queryTag)
  const [data, setData] = useState(null)
  const [hubSquad, setHubSquad] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [overviewMode, setOverviewMode] = useState(false)
  const [copied, setCopied] = useState(false)
  const [imageStatus, setImageStatus] = useState('idle')
  const countdown = useLockCountdown(data?.lockAt || hubSquad?.lockAt || FALLBACK_LOCK_MS)

  useEffect(() => {
    setOverviewMode(false)
    setError('')
    setData(null)

    let cancelled = false
    if (view === 'hub') {
      setLoading(true)
      fetchWrappedJson('/.netlify/functions/first-blood-wrapped?mode=squad')
        .then(res => { if (!cancelled) setHubSquad(res) })
        .catch(() => { /* Hub search still works even if preview fails */ })
        .finally(() => { if (!cancelled) setLoading(false) })
    } else if (view === 'squad') {
      setLoading(true)
      fetchWrappedJson('/.netlify/functions/first-blood-wrapped?mode=squad')
        .then(res => { if (!cancelled) setData(res) })
        .catch(err => { if (!cancelled) setError(err.message) })
        .finally(() => { if (!cancelled) setLoading(false) })
    } else if (view === 'player' && decodedName && queryTag) {
      setNameInput(decodedName)
      setTagInput(queryTag)
      setLoading(true)
      fetchWrappedJson(
        `/.netlify/functions/first-blood-wrapped?mode=player&gameName=${encodeURIComponent(decodedName)}&tagLine=${encodeURIComponent(queryTag)}`,
      )
        .then(res => { if (!cancelled) setData(res) })
        .catch(err => { if (!cancelled) setError(err.message) })
        .finally(() => { if (!cancelled) setLoading(false) })
    }
    return () => { cancelled = true }
  }, [view, decodedName, queryTag])

  const handleCopyLink = () => {
    if (!navigator.clipboard) return
    navigator.clipboard.writeText(window.location.href).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }).catch(() => {})
  }

  const handleSearch = e => {
    e.preventDefault()
    const cleanName = nameInput.trim()
    const cleanTag = tagInput.replace(/^#/, '').trim()
    if (!cleanName || !cleanTag) return
    navigate(`/first-blood/wrapped/2026/player/${encodeURIComponent(cleanName)}?tag=${encodeURIComponent(cleanTag)}`)
  }

  const handleCopyImage = () => {
    const active = data?.hasData && data.mode === view ? data : null
    if (!active) return
    const action = view === 'squad' ? copySquadWrappedCard(active) : copyPlayerWrappedCard(active)
    action
      .then(() => {
        setImageStatus('copied')
        setTimeout(() => setImageStatus('idle'), 2500)
      })
      .catch(() => {
        setImageStatus('error')
        setTimeout(() => setImageStatus('idle'), 3000)
      })
  }

  const activeData = data?.hasData && data.mode === view ? data : null

  const slides = useMemo(() => {
    if (!activeData) return []
    return view === 'squad'
      ? buildSquadSlides(activeData, { onCopyLink: handleCopyLink, copied, onCopyImage: handleCopyImage, imageStatus })
      : buildPlayerSlides(activeData, { onCopyLink: handleCopyLink, copied, onCopyImage: handleCopyImage, imageStatus })
  }, [activeData, view, copied, imageStatus])

  const lockBadge = view === 'hub'
    ? countdown.label
    : (activeData?.locked || countdown.locked ? '2026 Archive · Locked Dec 15' : 'Live Preview · Locks Dec 15 · 3 PM PT')

  // Story deck mode (player or squad)
  if ((view === 'player' || view === 'squad') && activeData && !overviewMode) {
    return (
      <>
        <Meta
          title={view === 'squad' ? 'Squad Wrapped 2026 — First Blood' : `${activeData.player.riotId} · 2026 First Blood Wrapped`}
          description="2026 ARAM: Mayhem First Blood Wrapped — personal stats, biggest squads, and friend-group awards."
        />
        <WrappedDeck
          key={`${view}:${view === 'player' ? activeData.player.riotId : 'squad'}`}
          slides={slides}
          headerLabel={view === 'squad' ? 'Squad Wrapped 2026' : `${activeData.player.riotId} · 2026 Wrapped`}
          lockBadge={lockBadge}
          onExit={() => navigate('/first-blood/wrapped/2026')}
          onToggleOverview={() => setOverviewMode(true)}
        />
      </>
    )
  }

  // All-Cards scrollable summary view
  if ((view === 'player' || view === 'squad') && activeData && overviewMode) {
    return (
      <Layout>
        <Meta
          title={view === 'squad' ? 'Squad Wrapped 2026 — All Cards' : `${activeData.player.riotId} · 2026 Wrapped Summary`}
          description="Full 2026 First Blood Wrapped card overview."
        />
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-bold tracking-[0.2em] uppercase text-hp-accent">{lockBadge}</p>
            <h1 className="text-3xl sm:text-4xl font-black mt-1">
              {view === 'squad' ? 'Squad Wrapped 2026' : `${activeData.player.riotId} · 2026 Wrapped`}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setOverviewMode(false)}
              className="rounded-lg bg-red-500 hover:bg-red-400 text-white font-bold px-4 py-2 text-sm"
            >
              Play Story Deck ▶
            </button>
            <button
              type="button"
              onClick={() => (view === 'squad' ? downloadSquadWrappedCard(activeData) : downloadPlayerWrappedCard(activeData))}
              className="rounded-lg border border-hp-border bg-hp-surface hover:bg-hp-elevated px-4 py-2 text-sm font-bold"
            >
              Download PNG
            </button>
            <Link
              to="/first-blood/wrapped/2026"
              className="rounded-lg border border-hp-border bg-hp-surface hover:bg-hp-elevated px-4 py-2 text-sm font-semibold text-hp-muted"
            >
              Hub
            </Link>
          </div>
        </div>

        <div className="space-y-6">
          {slides.map(slide => (
            <section
              key={slide.id}
              className="rounded-3xl border border-white/15 bg-gradient-to-br from-[#190c14] via-[#10101a] to-[#09090f] p-6 sm:p-8 text-white"
            >
              {slide.render()}
            </section>
          ))}
        </div>
      </Layout>
    )
  }

  // Loading / Error / Empty states for player or squad routes
  if (view === 'player' || view === 'squad') {
    return (
      <Layout>
        <Meta title="2026 First Blood Wrapped" description="2026 ARAM: Mayhem recap." />
        <div className="max-w-xl mx-auto py-16 text-center space-y-4">
          <p className="text-xs font-bold tracking-[0.22em] uppercase text-red-400">FIRST BLOOD WRAPPED · 2026</p>
          {loading && <p className="text-lg text-hp-muted">Crunching your 2026 Mayhem chaos…</p>}
          {error && <p className="text-red-400 font-semibold">{error}</p>}
          {!loading && !error && data && !data.hasData && (
            <>
              <h1 className="text-3xl font-black">No 2026 matches found</h1>
              <p className="text-hp-muted">
                We couldn't find any recorded ARAM: Mayhem games in 2026 (through Dec 15) for{' '}
                <b>{view === 'player' ? `${decodedName}#${queryTag}` : 'this server'}</b>.
              </p>
            </>
          )}
          {!loading && (
            <div className="pt-4">
              <Link
                to="/first-blood/wrapped/2026"
                className="inline-flex rounded-lg bg-red-500 hover:bg-red-400 text-white font-bold px-5 py-2.5 text-sm"
              >
                ← Back to 2026 Wrapped Hub
              </Link>
            </div>
          )}
        </div>
      </Layout>
    )
  }

  // Hub Page (/first-blood/wrapped/2026)
  return (
    <Layout>
      <Meta
        title="2026 First Blood Wrapped — ARAM: Mayhem"
        description="Your 2026 ARAM: Mayhem recap — Personal Wrapped & Squad Awards."
      />

      <div className="mb-10">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold tracking-[0.2em] text-hp-accent uppercase">ARAM: MAYHEM · 2026 RECAP</span>
          <span className="rounded-full border border-red-500/40 bg-red-500/10 px-3 py-0.5 text-[11px] font-bold text-red-300">
            {lockBadge}
          </span>
        </div>
        <h1 className="text-4xl sm:text-6xl font-black tracking-tight mt-3 leading-[1.04]">
          First Blood <span className="text-red-500">Wrapped 2026</span>
        </h1>
        <p className="text-hp-muted mt-4 max-w-2xl">
          A Spotify-style tap-through recap of your 2026 ARAM: Mayhem chaos — first bloods, fastest throws,
          cursed duos, biggest recurring squads, and Discord-ready receipts. Final numbers lock Dec 15 at 3:00 PM PT.
        </p>
      </div>

      {/* Squad Wrapped Hero Card */}
      <section className="mb-10 rounded-2xl border border-red-500/35 bg-gradient-to-br from-rose-950/60 via-hp-surface to-hp-surface p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <p className="text-[11px] font-extrabold tracking-[0.22em] uppercase text-rose-400">SERVER-WIDE STORY DECK</p>
            <h2 className="text-2xl sm:text-3xl font-black">The 2026 First Blood Awards</h2>
            <p className="text-sm text-hp-muted">
              See who played together the most, the biggest recurring squad of 2026, the Dream Team vs. Most Cursed Duo,
              the First-Death Hall of Shame, Pentakill leaders, and yearbook superlatives.
            </p>
            {hubSquad?.hasData && (
              <div className="flex flex-wrap gap-4 pt-2 text-xs text-hp-muted">
                <span><strong className="text-hp-text">{hubSquad.overview.totalMatches}</strong> games</span>
                <span><strong className="text-hp-text">~{hubSquad.overview.estimatedHours}h</strong> played</span>
                <span><strong className="text-hp-text">{hubSquad.overview.totalPentakills}</strong> pentakills</span>
                {hubSquad.squads?.biggestRecurringSquad && (
                  <span>
                    Top stack: <strong className="text-emerald-400">{hubSquad.squads.biggestRecurringSquad.size}-stack</strong> ({hubSquad.squads.biggestRecurringSquad.games}g)
                  </span>
                )}
              </div>
            )}
          </div>
          <Link
            to="/first-blood/wrapped/2026/squad"
            className="inline-flex items-center justify-center rounded-xl bg-red-500 hover:bg-red-400 text-white font-extrabold px-7 py-4 text-sm tracking-wide shrink-0 shadow-lg shadow-red-500/20 transition-colors"
          >
            Launch Squad Wrapped →
          </Link>
        </div>
      </section>

      {/* Personal Wrapped Search + Quick Picks */}
      <section className="rounded-2xl border border-hp-border bg-hp-surface p-6 sm:p-8">
        <p className="text-[11px] font-extrabold tracking-[0.22em] uppercase text-hp-accent">PERSONAL STORY DECK</p>
        <h2 className="text-2xl font-black mt-1">Open Your 2026 Personal Wrapped</h2>
        <p className="text-sm text-hp-muted mt-1">
          Enter any Riot ID captured by the First Blood recorders — or pick a regular below.
        </p>

        <form onSubmit={handleSearch} className="mt-5 flex flex-col sm:flex-row bg-hp-bg border border-hp-border rounded-lg overflow-hidden max-w-3xl">
          <input
            className="flex-1 bg-transparent px-5 py-4 outline-none"
            value={nameInput}
            onChange={e => setNameInput(e.target.value)}
            placeholder="Eriseths"
          />
          <div className="flex items-center border-t sm:border-t-0 sm:border-l border-hp-border px-4">
            <b className="text-hp-muted">#</b>
            <input
              className="w-24 bg-transparent px-2 py-4 outline-none"
              value={tagInput}
              onChange={e => setTagInput(e.target.value)}
              placeholder="NA1"
            />
          </div>
          <button className="bg-red-500 hover:bg-red-400 text-white font-bold px-7 py-4 transition-colors">
            Open Wrapped
          </button>
        </form>

        {hubSquad?.overview?.regularRoster?.length > 0 && (
          <div className="mt-6">
            <div className="text-[10px] font-bold tracking-[0.18em] uppercase text-hp-muted mb-2.5">
              QUICK PICK · 2026 REGULARS
            </div>
            <div className="flex flex-wrap gap-2">
              {hubSquad.overview.regularRoster.map(player => (
                <Link
                  key={player.name}
                  to={wrappedPlayerLink(player.name)}
                  className="inline-flex items-center gap-2 rounded-lg border border-hp-border bg-hp-bg hover:border-red-500/60 px-3.5 py-2 text-xs font-semibold transition-colors"
                >
                  <span>{player.name}</span>
                  <span className="text-[11px] text-hp-muted">{player.games}g</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="mt-8">
        <Link to="/first-blood" className="text-sm text-hp-muted hover:text-hp-accent">
          ← Back to First Blood stats
        </Link>
      </div>
    </Layout>
  )
}
