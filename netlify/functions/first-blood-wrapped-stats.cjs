const { riotIdKey, validRiotId } = require('./first-blood-core.cjs')

const WRAPPED_YEAR = 2026
const WRAPPED_TIMEZONE = 'America/Los_Angeles'
const WRAPPED_START_MS = Date.parse('2026-01-01T00:00:00-08:00')
const WRAPPED_LOCK_MS = Date.parse('2026-12-20T23:59:59.999-08:00')
const WRAPPED_LOCK_LABEL = 'Dec 20, 2026 · 11:59 PM PT'
const DEFAULT_MATCH_MINUTES = 18.5
const MIN_COMPLETED_STOMP_SECONDS = 300
const SESSION_GAP_MS = 90 * 60 * 1000

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const tzFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: WRAPPED_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hour12: false,
})

function pacificParts(timestampMs) {
  const parts = {}
  for (const part of tzFormatter.formatToParts(new Date(timestampMs))) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }
  const year = Number(parts.year)
  const month = Number(parts.month) // 1..12
  const day = Number(parts.day)
  const hour = Number(parts.hour) % 24
  return {
    year,
    month,
    day,
    hour,
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
    dateLabel: `${MONTH_NAMES[month - 1]} ${day}`,
  }
}

function formatClock(seconds) {
  const safe = Math.max(0, Math.round(Number(seconds) || 0))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

function formatHour(hour) {
  const h = ((Number(hour) % 24) + 24) % 24
  if (h === 0) return '12 AM'
  if (h < 12) return `${h} AM`
  if (h === 12) return '12 PM'
  return `${h - 12} PM`
}

function pct(num, den) {
  return den ? Math.round((num / den) * 100) : 0
}

function round1(value) {
  return Math.round(value * 10) / 10
}

function isLocked(nowMs = Date.now()) {
  return nowMs >= WRAPPED_LOCK_MS
}

function canonicalChampionName(value) {
  const raw = String(value || '').trim()
  if (!raw || raw.toLowerCase() === 'unknown') return ''
  if (/^mega\s*gnar$/i.test(raw)) return 'Gnar'
  return raw
}

function usableParticipant(participant) {
  return Boolean(participant && participant.hasRiotId !== false && validRiotId(participant.name))
}

function participantShortKey(value) {
  return String(value || '').normalize('NFKC').replace(/\s*#.*$/, '').trim().toLowerCase()
}

function normalizeMatch(raw) {
  if (!raw || typeof raw !== 'object') return null
  const data = raw.match_data && typeof raw.match_data === 'object' ? raw.match_data : raw
  const id = String(raw.match_id || data.id || '')
  const createdAt = Number(raw.game_created_at ?? data.createdAt ?? 0)
  if (!id || !Number.isFinite(createdAt) || createdAt < WRAPPED_START_MS || createdAt > WRAPPED_LOCK_MS) {
    return null
  }
  const participants = Array.isArray(raw.participants)
    ? raw.participants
    : (Array.isArray(data.participants) ? data.participants : [])
  if (!participants.length) return null

  const rawGameTime = Number(raw.game_time ?? data.liveData?.gameTime ?? 0)
  const gameTime = Number.isFinite(rawGameTime) && rawGameTime > 0 ? rawGameTime : 0
  const firstBlood = raw.first_blood || data.firstBlood || null
  const fbTimestampMs = Number(firstBlood?.timestamp || 0)
  const firstBloodSeconds = Number.isFinite(fbTimestampMs) && fbTimestampMs > 0
    ? (fbTimestampMs > 10000 ? fbTimestampMs / 1000 : fbTimestampMs)
    : null

  const winValue = typeof raw.win === 'boolean' ? raw.win : (typeof data.win === 'boolean' ? data.win : null)

  return {
    id,
    createdAt,
    gameTime,
    win: winValue,
    winningTeam: raw.winning_team || data.winningTeam || null,
    firstBlood,
    firstBloodSeconds,
    pentakills: Array.isArray(data.pentakills) ? data.pentakills : [],
    participants,
  }
}

function extractScores(participant) {
  const kills = Number.isFinite(Number(participant.scores?.kills))
    ? Number(participant.scores.kills)
    : (participant.kills != null && Number.isFinite(Number(participant.kills)) ? Number(participant.kills) : null)
  const deaths = participant.scores?.deaths != null && Number.isFinite(Number(participant.scores.deaths))
    ? Number(participant.scores.deaths)
    : null
  const assists = participant.scores?.assists != null && Number.isFinite(Number(participant.scores.assists))
    ? Number(participant.scores.assists)
    : null
  return { kills, deaths, assists }
}

function extractSpells(participant) {
  const s1 = participant.summonerSpells?.summonerSpellOne?.displayName || ''
  const s2 = participant.summonerSpells?.summonerSpellTwo?.displayName || ''
  return [s1, s2].map(v => String(v || '').trim()).filter(Boolean)
}

function extractItems(participant) {
  return Array.isArray(participant.items) ? participant.items : []
}

function hasItem(items, id, regex) {
  return items.some(item => Number(item?.itemID) === id || regex.test(String(item?.displayName || '')))
}

function resolveFirstBloodParticipants(match) {
  const participants = match.participants || []
  let killer = participants.find(p => p.gotFirstBlood === true) || null
  let victim = participants.find(p => p.wasFirstDeath === true) || null

  if (!killer && match.firstBlood?.killer?.name) {
    const key = participantShortKey(match.firstBlood.killer.name)
    killer = participants.find(p => participantShortKey(p.name) === key) || null
  }
  if (!victim && match.firstBlood?.victim?.name) {
    const key = participantShortKey(match.firstBlood.victim.name)
    victim = participants.find(p => participantShortKey(p.name) === key) || null
  }
  return { killer, victim }
}

function displayNameMap(matches) {
  const counts = new Map()
  for (const match of matches) {
    for (const p of match.participants) {
      if (!usableParticipant(p)) continue
      const key = riotIdKey(p.name)
      const entry = counts.get(key) || { latest: p.name, seen: 0 }
      entry.seen += 1
      entry.latest = p.name
      counts.set(key, entry)
    }
  }
  const names = new Map()
  for (const [key, entry] of counts) names.set(key, entry.latest)
  return names
}

function computeArchetype(summary) {
  const { volume, firstBlood, mayhem, peaks, squad } = summary
  const totalStack45 = (squad.stackSizeBreakdown[4]?.games || 0) + (squad.stackSizeBreakdown[5]?.games || 0)
  const stack45Pct = pct(totalStack45, volume.games)

  if (mayhem.itemGames >= 15 && mayhem.heartsteels >= 20 && (mayhem.heartsteels / mayhem.itemGames) >= 0.22) {
    return {
      id: 'heartsteel-addict',
      title: 'The Heartsteel Addict',
      tagline: 'Lives for the CLANG, dies for the CLANG',
      roast: `You built Heartsteel in ${mayhem.heartsteels} of ${mayhem.itemGames} tracked games (${pct(mayhem.heartsteels, mayhem.itemGames)}%). No team comp could stop you from chasing stacks.`,
      accent: 'crimson',
    }
  }
  if (mayhem.spellGames >= 10 && (mayhem.exhaustGames >= 10 || mayhem.clarityGames >= 15 || mayhem.barrierGames >= 15)) {
    const crimeSpell = mayhem.exhaustGames >= 10
      ? { name: 'Exhaust', count: mayhem.exhaustGames }
      : mayhem.clarityGames >= mayhem.barrierGames
        ? { name: 'Clarity', count: mayhem.clarityGames }
        : { name: 'Barrier', count: mayhem.barrierGames }
    return {
      id: 'spell-criminal',
      title: crimeSpell.name === 'Clarity' ? 'The Clarity Copium Addict' : crimeSpell.name === 'Barrier' ? 'The Barrier KDA Player' : 'The Exhaust Criminal',
      tagline: 'Refuses to respect the Snowball code',
      roast: `You locked ${crimeSpell.name} in ${crimeSpell.count} ARAM: Mayhem games instead of taking Snowball like an adult.`,
      accent: 'amber',
    }
  }
  if (firstBlood.fdRate >= 15 && volume.games >= 10) {
    return {
      id: 'bush-check-martyr',
      title: 'The Bush-Check Martyr',
      tagline: 'First in, first to the grey screen',
      roast: `You donated First Death in ${firstBlood.fdRate}% of your games (${firstBlood.firstDeaths} times). Someone had to facecheck that brush — and it was always you.`,
      accent: 'red',
    }
  }
  if (firstBlood.fbRate >= 15 && volume.games >= 10) {
    return {
      id: 'first-blood-menace',
      title: 'The 0:45 Menace',
      tagline: 'No peace treaties before minions spawn',
      roast: `You drew First Blood in ${firstBlood.fbRate}% of your games (${firstBlood.firstBloods} kills)${firstBlood.fastestFB ? `, peaking with a ${firstBlood.fastestFB.timeLabel} deletion` : ''}.`,
      accent: 'crimson',
    }
  }
  if (peaks.pentakills.total >= 3) {
    return {
      id: 'pentakill-protagonist',
      title: 'The Pentakill Protagonist',
      tagline: 'Everyone else is just a supporting actor',
      roast: `${peaks.pentakills.total} Pentakills in 2026${peaks.bestKillGame ? ` and a ${peaks.bestKillGame.kills}-kill high score` : ''}. Main-character syndrome, fully justified.`,
      accent: 'fuchsia',
    }
  }
  if (volume.lateNightPct >= 30 && volume.games >= 15) {
    return {
      id: 'queue-goblin',
      title: 'The 2 AM Queue Goblin',
      tagline: '"One more game" was never one more game',
      roast: `${volume.lateNightPct}% of your games started between midnight and 5 AM PT. Sleep is temporary; Mayhem is forever.`,
      accent: 'violet',
    }
  }
  if (mayhem.prismatic.picks >= 8 && mayhem.prismatic.winRate >= 58) {
    return {
      id: 'prismatic-high-roller',
      title: 'The Prismatic High-Roller',
      tagline: 'Rigged augment RNG confirmed',
      roast: `You hit a ${mayhem.prismatic.winRate}% win rate across ${mayhem.prismatic.picks} Prismatic augment picks. Riot's slot machine clearly plays favorites.`,
      accent: 'fuchsia',
    }
  }
  if (stack45Pct >= 45 && volume.games >= 15) {
    return {
      id: 'five-stack-general',
      title: 'The Full-Stack General',
      tagline: 'Never queues without the Discord call',
      roast: `${stack45Pct}% of your games were in a 4- or 5-stack. Comms loud, builds questionable, loyalty unmatched.`,
      accent: 'emerald',
    }
  }
  if (firstBlood.bystanderRate >= 84 && volume.games >= 10) {
    return {
      id: 'the-ghost',
      title: 'The Abyssal Ghost',
      tagline: 'Watched the level 3 brawl from a safe distance',
      roast: `You stayed out of First Blood AND First Death in ${firstBlood.bystanderRate}% of games. Either peak spacing or chronic cowardice.`,
      accent: 'cyan',
    }
  }
  if (volume.completedGames >= 15 && volume.winRate >= 56) {
    return {
      id: 'certified-carry',
      title: 'The Certified Carry',
      tagline: 'Actually here to destroy the Nexus',
      roast: `A ${volume.winRate}% win rate across ${volume.completedGames} completed games. Your friends' win rates owe you rent.`,
      accent: 'emerald',
    }
  }
  return {
    id: 'mayhem-regular',
    title: 'The Mayhem Regular',
    tagline: 'Pure ARAM chaos, zero regrets',
    roast: `${volume.games} games of ARAM: Mayhem in 2026 — ${firstBlood.firstBloods} First Bloods, ${firstBlood.firstDeaths} First Deaths, and roughly ${volume.estimatedHours} hours on the bridge.`,
    accent: 'orange',
  }
}

function buildPlayerWrapped(rawMatches, targetRiotId, { nowMs = Date.now() } = {}) {
  const targetKey = riotIdKey(targetRiotId)
  const normalized = (rawMatches || [])
    .map(normalizeMatch)
    .filter(Boolean)
    .sort((a, b) => a.createdAt - b.createdAt)

  const playerEntries = []
  for (const match of normalized) {
    const me = match.participants.find(p => usableParticipant(p) && riotIdKey(p.name) === targetKey)
    if (me) playerEntries.push({ match, me })
  }

  const names = displayNameMap(playerEntries.map(e => e.match))
  const resolvedRiotId = names.get(targetKey) || targetRiotId

  if (!playerEntries.length) {
    return {
      year: WRAPPED_YEAR,
      mode: 'player',
      locked: isLocked(nowMs),
      lockAt: WRAPPED_LOCK_MS,
      lockLabel: WRAPPED_LOCK_LABEL,
      player: {
        riotId: resolvedRiotId,
        gameName: resolvedRiotId.split('#')[0],
        tagLine: resolvedRiotId.split('#').slice(1).join('#'),
      },
      hasData: false,
      games: 0,
    }
  }

  // Volume & temporal stats
  let completedGames = 0
  let wins = 0
  let trackedDurationGames = 0
  let trackedDurationSec = 0
  const months = MONTH_NAMES.map((label, idx) => ({ month: idx + 1, label, games: 0, wins: 0 }))
  const dayMap = new Map()
  const hourCounts = Array(24).fill(0)
  let lateNightGames = 0
  let currentWinStreak = 0
  let longestWinStreak = 0
  let currentLossStreak = 0
  let longestLossStreak = 0

  // Session tracking (consecutive games within 90 min)
  let currentSession = null
  let longestSession = { count: 0, dateLabel: '', wins: 0, losses: 0 }

  // First blood stats
  let firstBloods = 0
  let firstDeaths = 0
  let fbCompleted = 0
  let fbWins = 0
  let fdCompleted = 0
  let fdWins = 0
  let fbTimeSum = 0
  let fbTimeCount = 0
  let fdTimeSum = 0
  let fdTimeCount = 0
  let fastestFB = null
  let fastestFD = null
  let slowestLobbyFB = null
  const nemesisMap = new Map()
  const preyMap = new Map()

  // Champion, augment, item, spell, peak stats
  const champMap = new Map()
  const augmentMap = new Map()
  const comboMap = new Map()
  let augmentGames = 0
  let prismaticPicks = 0
  let prismaticWins = 0
  let prismaticCompleted = 0

  let spellGames = 0
  let snowballGames = 0
  let exhaustGames = 0
  let clarityGames = 0
  let barrierGames = 0
  let ghostGames = 0
  let flashGames = 0

  let itemGames = 0
  let goldenSpatulas = 0
  let heartsteels = 0
  let collectors = 0

  let totalKills = 0
  let killGames = 0
  let totalDeaths = 0
  let totalAssists = 0
  let kdaGames = 0
  let totalPentas = 0
  const pentaHighlights = []
  let bestKillGame = null
  let bestAssistGame = null
  let highestDeathGame = null
  let longestGame = null
  let shortestStomp = null

  // Teammates (pass 1 to determine known squadmates)
  const teammateMap = new Map()

  for (const { match, me } of playerEntries) {
    const parts = pacificParts(match.createdAt)
    const mEntry = months[parts.month - 1]
    mEntry.games += 1
    if (me.won === true) mEntry.wins += 1

    const dEntry = dayMap.get(parts.isoDate) || { isoDate: parts.isoDate, dateLabel: parts.dateLabel, games: 0, wins: 0, losses: 0 }
    dEntry.games += 1
    if (me.won === true) dEntry.wins += 1
    else if (me.won === false) dEntry.losses += 1
    dayMap.set(parts.isoDate, dEntry)

    hourCounts[parts.hour] += 1
    if (parts.hour >= 0 && parts.hour <= 4) lateNightGames += 1

    // Session chain
    if (!currentSession || match.createdAt - currentSession.lastAt > SESSION_GAP_MS) {
      currentSession = { count: 1, dateLabel: parts.dateLabel, wins: me.won === true ? 1 : 0, losses: me.won === false ? 1 : 0, lastAt: match.createdAt }
    } else {
      currentSession.count += 1
      if (me.won === true) currentSession.wins += 1
      else if (me.won === false) currentSession.losses += 1
      currentSession.lastAt = match.createdAt
    }
    if (currentSession.count > longestSession.count) {
      longestSession = { count: currentSession.count, dateLabel: currentSession.dateLabel, wins: currentSession.wins, losses: currentSession.losses }
    }

    if (typeof me.won === 'boolean') {
      completedGames += 1
      if (me.won) {
        wins += 1
        currentWinStreak += 1
        currentLossStreak = 0
        if (currentWinStreak > longestWinStreak) longestWinStreak = currentWinStreak
      } else {
        currentLossStreak += 1
        currentWinStreak = 0
        if (currentLossStreak > longestLossStreak) longestLossStreak = currentLossStreak
      }
    }

    if (match.gameTime >= 180) {
      trackedDurationGames += 1
      trackedDurationSec += match.gameTime
      if (!longestGame || match.gameTime > longestGame.seconds) {
        longestGame = {
          seconds: Math.round(match.gameTime),
          timeLabel: formatClock(match.gameTime),
          champion: me.champion || 'Unknown',
          dateLabel: parts.dateLabel,
          won: me.won,
        }
      }
      if (me.won === true && match.gameTime >= MIN_COMPLETED_STOMP_SECONDS) {
        if (!shortestStomp || match.gameTime < shortestStomp.seconds) {
          shortestStomp = {
            seconds: Math.round(match.gameTime),
            timeLabel: formatClock(match.gameTime),
            champion: me.champion || 'Unknown',
            dateLabel: parts.dateLabel,
            won: true,
          }
        }
      }
    }

    // First blood & first death
    const { killer, victim } = resolveFirstBloodParticipants(match)
    if (match.firstBloodSeconds != null) {
      if (!slowestLobbyFB || match.firstBloodSeconds > slowestLobbyFB.seconds) {
        slowestLobbyFB = {
          seconds: Math.round(match.firstBloodSeconds),
          timeLabel: formatClock(match.firstBloodSeconds),
          dateLabel: parts.dateLabel,
          killer: killer?.name || match.firstBlood?.killer?.name || 'Unknown',
          victim: victim?.name || match.firstBlood?.victim?.name || 'Unknown',
        }
      }
    }

    if (me.gotFirstBlood) {
      firstBloods += 1
      if (typeof me.won === 'boolean') {
        fbCompleted += 1
        if (me.won) fbWins += 1
      }
      if (match.firstBloodSeconds != null) {
        fbTimeSum += match.firstBloodSeconds
        fbTimeCount += 1
        if (!fastestFB || match.firstBloodSeconds < fastestFB.seconds) {
          fastestFB = {
            seconds: Math.round(match.firstBloodSeconds),
            timeLabel: formatClock(match.firstBloodSeconds),
            champion: me.champion || 'Unknown',
            victim: victim?.name || match.firstBlood?.victim?.name || 'Unknown',
            victimChampion: victim?.champion || match.firstBlood?.victim?.champion || null,
            dateLabel: parts.dateLabel,
            won: me.won,
          }
        }
      }
      if (victim && usableParticipant(victim)) {
        const vKey = riotIdKey(victim.name)
        const entry = preyMap.get(vKey) || { name: names.get(vKey) || victim.name, count: 0 }
        entry.count += 1
        preyMap.set(vKey, entry)
      }
    }

    if (me.wasFirstDeath) {
      firstDeaths += 1
      if (typeof me.won === 'boolean') {
        fdCompleted += 1
        if (me.won) fdWins += 1
      }
      if (match.firstBloodSeconds != null) {
        fdTimeSum += match.firstBloodSeconds
        fdTimeCount += 1
        if (!fastestFD || match.firstBloodSeconds < fastestFD.seconds) {
          fastestFD = {
            seconds: Math.round(match.firstBloodSeconds),
            timeLabel: formatClock(match.firstBloodSeconds),
            champion: me.champion || 'Unknown',
            killer: killer?.name || match.firstBlood?.killer?.name || 'Unknown',
            killerChampion: killer?.champion || match.firstBlood?.killer?.champion || null,
            dateLabel: parts.dateLabel,
            won: me.won,
          }
        }
      }
      if (killer && usableParticipant(killer)) {
        const kKey = riotIdKey(killer.name)
        const entry = nemesisMap.get(kKey) || { name: names.get(kKey) || killer.name, count: 0 }
        entry.count += 1
        nemesisMap.set(kKey, entry)
      }
    }

    // Scores & Pentakills
    const { kills, deaths, assists } = extractScores(me)
    const pentas = Number(me.pentakills || 0)
    if (pentas > 0) {
      totalPentas += pentas
      pentaHighlights.push({
        champion: me.champion || 'Unknown',
        dateLabel: parts.dateLabel,
        kills,
        pentas,
        won: me.won,
      })
    }
    if (kills != null) {
      totalKills += kills
      killGames += 1
      if (!bestKillGame || kills > bestKillGame.kills) {
        bestKillGame = { kills, deaths, assists, champion: me.champion || 'Unknown', dateLabel: parts.dateLabel, won: me.won }
      }
    }
    if (deaths != null && assists != null) {
      totalDeaths += deaths
      totalAssists += assists
      kdaGames += 1
      if (!bestAssistGame || assists > bestAssistGame.assists) {
        bestAssistGame = { kills, deaths, assists, champion: me.champion || 'Unknown', dateLabel: parts.dateLabel, won: me.won }
      }
      if (!highestDeathGame || deaths > highestDeathGame.deaths) {
        highestDeathGame = { kills, deaths, assists, champion: me.champion || 'Unknown', dateLabel: parts.dateLabel, won: me.won }
      }
    }

    // Champions
    const champName = canonicalChampionName(me.champion)
    if (champName) {
      const c = champMap.get(champName) || {
        name: champName, games: 0, completed: 0, wins: 0, firstBloods: 0, firstDeaths: 0, kills: 0, killGames: 0, pentakills: 0,
      }
      c.games += 1
      if (typeof me.won === 'boolean') {
        c.completed += 1
        if (me.won) c.wins += 1
      }
      if (me.gotFirstBlood) c.firstBloods += 1
      if (me.wasFirstDeath) c.firstDeaths += 1
      if (kills != null) { c.kills += kills; c.killGames += 1 }
      c.pentakills += pentas
      champMap.set(champName, c)
    }

    // Augments
    const augs = Array.isArray(me.augments) ? me.augments : []
    if (augs.length) {
      augmentGames += 1
      for (const aug of augs) {
        if (aug?.id == null) continue
        const a = augmentMap.get(aug.id) || {
          id: Number(aug.id),
          name: String(aug.name || `Augment ${aug.id}`),
          rarity: String(aug.rarity || 'kUnknown'),
          games: 0, completed: 0, wins: 0,
        }
        a.games += 1
        if (typeof me.won === 'boolean') {
          a.completed += 1
          if (me.won) a.wins += 1
        }
        augmentMap.set(aug.id, a)

        if (a.rarity === 'kPrismatic') {
          prismaticPicks += 1
          if (typeof me.won === 'boolean') {
            prismaticCompleted += 1
            if (me.won) prismaticWins += 1
          }
        }

        if (champName) {
          const comboKey = `${champName}::${a.id}`
          const combo = comboMap.get(comboKey) || {
            champion: champName,
            augment: { id: a.id, name: a.name, rarity: a.rarity },
            games: 0, completed: 0, wins: 0,
          }
          combo.games += 1
          if (typeof me.won === 'boolean') {
            combo.completed += 1
            if (me.won) combo.wins += 1
          }
          comboMap.set(comboKey, combo)
        }
      }
    }

    // Summoner spells
    const spells = extractSpells(me)
    if (spells.length) {
      spellGames += 1
      if (spells.some(s => /mark|snowball/i.test(s))) snowballGames += 1
      if (spells.some(s => /exhaust/i.test(s))) exhaustGames += 1
      if (spells.some(s => /clarity/i.test(s))) clarityGames += 1
      if (spells.some(s => /barrier/i.test(s))) barrierGames += 1
      if (spells.some(s => /ghost/i.test(s))) ghostGames += 1
      if (spells.some(s => /flash/i.test(s))) flashGames += 1
    }

    // Items
    const items = extractItems(me)
    if (items.length) {
      itemGames += 1
      if (hasItem(items, 994403, /golden spatula/i)) goldenSpatulas += 1
      if (hasItem(items, 3084, /heartsteel/i)) heartsteels += 1
      if (hasItem(items, 6676, /the collector/i)) collectors += 1
    }

    // Teammate tracking
    if (me.team) {
      for (const p of match.participants) {
        if (!usableParticipant(p) || p.team !== me.team) continue
        const pKey = riotIdKey(p.name)
        if (pKey === targetKey) continue
        const t = teammateMap.get(pKey) || {
          key: pKey, name: names.get(pKey) || p.name, games: 0, completed: 0, wins: 0, firstBloods: 0, firstDeaths: 0,
        }
        t.games += 1
        if (typeof me.won === 'boolean') {
          t.completed += 1
          if (me.won) t.wins += 1
        }
        if (p.gotFirstBlood) t.firstBloods += 1
        if (p.wasFirstDeath) t.firstDeaths += 1
        teammateMap.set(pKey, t)
      }
    }
  }

  // Pass 2: Infer squads / stacks using known squadmates (>=4 games for 100+ match histories, >=3 for 20+, else >=2)
  const squadMateThreshold = playerEntries.length >= 100 ? 4 : (playerEntries.length >= 20 ? 3 : 2)
  const knownMates = new Set(
    [...teammateMap.values()].filter(t => t.games >= squadMateThreshold).map(t => t.key),
  )

  const stackSizeBreakdown = {
    1: { games: 0, completed: 0, wins: 0 },
    2: { games: 0, completed: 0, wins: 0 },
    3: { games: 0, completed: 0, wins: 0 },
    4: { games: 0, completed: 0, wins: 0 },
    5: { games: 0, completed: 0, wins: 0 },
  }
  const exactStackMap = new Map()

  for (const { match, me } of playerEntries) {
    const matesOnTeam = me.team
      ? match.participants
          .filter(p => usableParticipant(p) && p.team === me.team)
          .map(p => riotIdKey(p.name))
          .filter(k => k !== targetKey && knownMates.has(k))
      : []
    const uniqueMembers = [...new Set([targetKey, ...matesOnTeam])].sort()
    const size = Math.min(5, uniqueMembers.length)
    const sizeBucket = stackSizeBreakdown[size]
    sizeBucket.games += 1
    if (typeof me.won === 'boolean') {
      sizeBucket.completed += 1
      if (me.won) sizeBucket.wins += 1
    }

    if (size >= 2) {
      const stackKey = uniqueMembers.join('|')
      const entry = exactStackMap.get(stackKey) || {
        size,
        members: uniqueMembers.map(k => names.get(k) || k),
        games: 0,
        completed: 0,
        wins: 0,
      }
      entry.games += 1
      if (typeof me.won === 'boolean') {
        entry.completed += 1
        if (me.won) entry.wins += 1
      }
      exactStackMap.set(stackKey, entry)
    }
  }

  const formatStack = s => s ? {
    size: s.size,
    members: s.members,
    games: s.games,
    completed: s.completed,
    wins: s.wins,
    losses: s.completed - s.wins,
    winRate: s.completed ? pct(s.wins, s.completed) : null,
  } : null

  const allStacks = [...exactStackMap.values()]
  const recurringStacks = allStacks.filter(s => s.games >= 2)
  const stackPool = recurringStacks.length ? recurringStacks : allStacks

  const mostPlayedStack = formatStack(
    [...stackPool].sort((a, b) => b.games - a.games || b.size - a.size || b.wins - a.wins)[0] || null,
  )

  let biggestRecurringSquad = null
  for (const targetSize of [5, 4, 3, 2]) {
    const candidates = stackPool
      .filter(s => s.size === targetSize)
      .sort((a, b) => b.games - a.games || b.wins - a.wins)
    if (candidates.length) {
      biggestRecurringSquad = formatStack(candidates[0])
      break
    }
  }

  const topStacks = [...stackPool]
    .sort((a, b) => b.games - a.games || b.size - a.size)
    .slice(0, 4)
    .map(formatStack)

  // Teammate awards
  const teammates = [...teammateMap.values()]
  const formatMate = t => t ? {
    name: t.name,
    games: t.games,
    completed: t.completed,
    wins: t.wins,
    losses: t.completed - t.wins,
    winRate: t.completed ? pct(t.wins, t.completed) : null,
    firstBloods: t.firstBloods,
    firstDeaths: t.firstDeaths,
    fbRate: pct(t.firstBloods, t.games),
    fdRate: pct(t.firstDeaths, t.games),
  } : null

  const rideOrDie = formatMate([...teammates].sort((a, b) => b.games - a.games || b.wins - a.wins)[0] || null)
  const duoMinCompleted = teammates.some(t => t.completed >= 10) ? 10 : (teammates.some(t => t.completed >= 5) ? 5 : 2)
  const qualifiedMates = teammates.filter(t => t.completed >= duoMinCompleted)
  const totalMateComp = teammates.reduce((n, t) => n + t.completed, 0)
  const baseMateWr = totalMateComp ? teammates.reduce((n, t) => n + t.wins, 0) / totalMateComp : 0.5
  const mateWrScore = t => (t.wins + baseMateWr * 10) / (t.completed + 10)

  const luckyCharm = formatMate(
    [...qualifiedMates].sort((a, b) => mateWrScore(b) - mateWrScore(a) || b.completed - a.completed)[0] || null,
  )
  const cursedCandidates = [...qualifiedMates]
    .filter(t => !luckyCharm || t.name !== luckyCharm.name)
    .sort((a, b) => mateWrScore(a) - mateWrScore(b) || b.completed - a.completed)
  const cursedDuo = formatMate(cursedCandidates[0] || null)

  const liabilityMin = teammates.some(t => t.games >= 10) ? 10 : (teammates.some(t => t.games >= 5) ? 5 : 2)
  const totalMateGames = teammates.reduce((n, t) => n + t.games, 0)
  const baseMateFd = totalMateGames ? teammates.reduce((n, t) => n + t.firstDeaths, 0) / totalMateGames : 0.1
  const mateFdScore = t => (t.firstDeaths + baseMateFd * 10) / (t.games + 10)
  const lobbyLiability = formatMate(
    teammates
      .filter(t => t.games >= liabilityMin && t.firstDeaths > 0)
      .sort((a, b) => mateFdScore(b) - mateFdScore(a) || b.firstDeaths - a.firstDeaths)[0] || null,
  )

  // Champions formatting
  const allChamps = [...champMap.values()].map(c => ({
    name: c.name,
    games: c.games,
    completed: c.completed,
    wins: c.wins,
    losses: c.completed - c.wins,
    winRate: c.completed ? pct(c.wins, c.completed) : null,
    firstBloods: c.firstBloods,
    firstDeaths: c.firstDeaths,
    avgKills: c.killGames ? round1(c.kills / c.killGames) : null,
    pentakills: c.pentakills,
  }))
  const topChampions = [...allChamps]
    .sort((a, b) => b.games - a.games || (b.winRate ?? -1) - (a.winRate ?? -1))
    .slice(0, 5)

  const champMin = allChamps.some(c => c.completed >= 5) ? 5 : 3
  const qualifiedChamps = allChamps.filter(c => c.completed >= champMin)
  const pocketPick = [...qualifiedChamps]
    .sort((a, b) => (b.wins / b.completed) - (a.wins / a.completed) || b.completed - a.completed)[0] || null
  const interventionPick = [...qualifiedChamps]
    .filter(c => c.winRate < 50 && (!pocketPick || c.name !== pocketPick.name))
    .sort((a, b) => (a.wins / a.completed) - (b.wins / b.completed) || b.completed - a.completed)[0] || null

  // Augments formatting
  const topAugments = [...augmentMap.values()]
    .sort((a, b) => b.games - a.games || b.wins - a.wins)
    .slice(0, 4)
    .map(a => ({
      id: a.id,
      name: a.name,
      rarity: a.rarity,
      games: a.games,
      wins: a.wins,
      losses: a.completed - a.wins,
      winRate: a.completed ? pct(a.wins, a.completed) : null,
    }))

  const signatureCombo = [...comboMap.values()]
    .filter(c => c.games >= 2)
    .sort((a, b) => b.wins - a.wins || b.games - a.games)[0] || null

  // Estimated total hours
  const avgSec = trackedDurationGames ? trackedDurationSec / trackedDurationGames : DEFAULT_MATCH_MINUTES * 60
  const untrackedGames = playerEntries.length - trackedDurationGames
  const estimatedTotalSec = trackedDurationSec + untrackedGames * avgSec

  const busiestMonth = [...months].sort((a, b) => b.games - a.games)[0]
  const busiestDay = [...dayMap.values()].sort((a, b) => b.games - a.games || b.wins - a.wins)[0]
  let peakHourIdx = 0
  for (let h = 1; h < 24; h++) {
    if (hourCounts[h] > hourCounts[peakHourIdx]) peakHourIdx = h
  }

  const bystanderGames = Math.max(0, playerEntries.length - firstBloods - firstDeaths)
  const nemesis = [...nemesisMap.values()].sort((a, b) => b.count - a.count)[0] || null
  const favoritePrey = [...preyMap.values()].sort((a, b) => b.count - a.count)[0] || null

  const summary = {
    year: WRAPPED_YEAR,
    mode: 'player',
    locked: isLocked(nowMs),
    lockAt: WRAPPED_LOCK_MS,
    lockLabel: WRAPPED_LOCK_LABEL,
    hasData: true,
    player: {
      riotId: resolvedRiotId,
      gameName: resolvedRiotId.split('#')[0],
      tagLine: resolvedRiotId.split('#').slice(1).join('#'),
    },
    volume: {
      games: playerEntries.length,
      completedGames,
      wins,
      losses: completedGames - wins,
      winRate: completedGames ? pct(wins, completedGames) : null,
      trackedDurationGames,
      trackedHours: round1(trackedDurationSec / 3600),
      estimatedHours: round1(estimatedTotalSec / 3600),
      months,
      busiestMonth,
      busiestDay,
      longestSession: longestSession.count >= 2 ? longestSession : null,
      peakHour: { hour: peakHourIdx, label: formatHour(peakHourIdx), games: hourCounts[peakHourIdx] },
      lateNightGames,
      lateNightPct: pct(lateNightGames, playerEntries.length),
      longestWinStreak,
      longestLossStreak,
    },
    firstBlood: {
      firstBloods,
      firstDeaths,
      bystanderGames,
      fbRate: pct(firstBloods, playerEntries.length),
      fdRate: pct(firstDeaths, playerEntries.length),
      bystanderRate: pct(bystanderGames, playerEntries.length),
      winRateAfterFB: fbCompleted >= 3 ? pct(fbWins, fbCompleted) : null,
      winRateAfterFD: fdCompleted >= 3 ? pct(fdWins, fdCompleted) : null,
      avgFbTimeSec: fbTimeCount ? Math.round(fbTimeSum / fbTimeCount) : null,
      avgFdTimeSec: fdTimeCount ? Math.round(fdTimeSum / fdTimeCount) : null,
      fastestFB,
      fastestFD,
      slowestLobbyFB,
      nemesis,
      favoritePrey,
    },
    champions: {
      uniqueCount: allChamps.length,
      topChampions,
      pocketPick,
      interventionPick,
    },
    mayhem: {
      augmentGames,
      topAugments,
      prismatic: {
        picks: prismaticPicks,
        wins: prismaticWins,
        completed: prismaticCompleted,
        winRate: prismaticCompleted ? pct(prismaticWins, prismaticCompleted) : null,
      },
      signatureCombo: signatureCombo ? {
        champion: signatureCombo.champion,
        augment: signatureCombo.augment,
        games: signatureCombo.games,
        wins: signatureCombo.wins,
        losses: signatureCombo.completed - signatureCombo.wins,
        winRate: signatureCombo.completed ? pct(signatureCombo.wins, signatureCombo.completed) : null,
      } : null,
      spellGames,
      snowballGames,
      snowballPct: pct(snowballGames, spellGames),
      exhaustGames,
      exhaustPct: pct(exhaustGames, spellGames),
      clarityGames,
      clarityPct: pct(clarityGames, spellGames),
      barrierGames,
      barrierPct: pct(barrierGames, spellGames),
      ghostGames,
      flashGames,
      itemGames,
      goldenSpatulas,
      heartsteels,
      heartsteelPct: pct(heartsteels, itemGames),
      collectors,
    },
    peaks: {
      totalKills,
      killGames,
      avgKills: killGames ? round1(totalKills / killGames) : null,
      totalDeaths,
      totalAssists,
      kdaGames,
      avgKda: kdaGames ? round1((totalKills + totalAssists) / Math.max(1, totalDeaths)) : null,
      pentakills: {
        total: totalPentas,
        highlights: pentaHighlights.slice(0, 5),
      },
      bestKillGame,
      bestAssistGame,
      highestDeathGame,
      longestGame,
      shortestStomp,
    },
    squad: {
      knownSquadmateCount: knownMates.size,
      stackSizeBreakdown: Object.fromEntries(
        Object.entries(stackSizeBreakdown).map(([size, b]) => [
          size,
          { games: b.games, completed: b.completed, wins: b.wins, losses: b.completed - b.wins, winRate: b.completed ? pct(b.wins, b.completed) : null },
        ]),
      ),
      mostPlayedStack,
      biggestRecurringSquad,
      topStacks,
      rideOrDie,
      luckyCharm,
      cursedDuo,
      lobbyLiability,
    },
  }

  summary.archetype = computeArchetype(summary)
  return summary
}

function buildSquadWrapped(rawMatches, { nowMs = Date.now() } = {}) {
  const matches = (rawMatches || [])
    .map(normalizeMatch)
    .filter(Boolean)
    .sort((a, b) => a.createdAt - b.createdAt)

  if (!matches.length) {
    return {
      year: WRAPPED_YEAR,
      mode: 'squad',
      locked: isLocked(nowMs),
      lockAt: WRAPPED_LOCK_MS,
      lockLabel: WRAPPED_LOCK_LABEL,
      hasData: false,
      overview: { totalMatches: 0 },
    }
  }

  const names = displayNameMap(matches)
  const playerMap = new Map()
  const months = MONTH_NAMES.map((label, idx) => ({ month: idx + 1, label, games: 0 }))
  const dayMap = new Map()
  const hourCounts = Array(24).fill(0)

  let completedMatches = 0
  let trackedDurationGames = 0
  let trackedDurationSec = 0
  let totalFirstBloods = 0
  let totalPentakills = 0
  let totalKillsAll = 0

  let fastestFirstBlood = null
  let pacifistLobby = null
  const rivalryMap = new Map()

  let killRecord = null
  let assistRecord = null
  let deathRecord = null

  // Pass 1: per-player aggregate & global records
  for (const match of matches) {
    const parts = pacificParts(match.createdAt)
    months[parts.month - 1].games += 1
    const dEntry = dayMap.get(parts.isoDate) || { isoDate: parts.isoDate, dateLabel: parts.dateLabel, games: 0 }
    dEntry.games += 1
    dayMap.set(parts.isoDate, dEntry)
    hourCounts[parts.hour] += 1

    if (match.participants.some(p => typeof p.won === 'boolean')) completedMatches += 1
    if (match.gameTime >= 180) {
      trackedDurationGames += 1
      trackedDurationSec += match.gameTime
    }

    const { killer, victim } = resolveFirstBloodParticipants(match)
    if (killer || victim || match.firstBlood) totalFirstBloods += 1

    if (match.firstBloodSeconds != null && (killer || victim)) {
      const fbObj = {
        seconds: Math.round(match.firstBloodSeconds),
        timeLabel: formatClock(match.firstBloodSeconds),
        killer: killer?.name || match.firstBlood?.killer?.name || 'Unknown',
        killerChampion: killer?.champion || match.firstBlood?.killer?.champion || null,
        victim: victim?.name || match.firstBlood?.victim?.name || 'Unknown',
        victimChampion: victim?.champion || match.firstBlood?.victim?.champion || null,
        dateLabel: parts.dateLabel,
      }
      if (!fastestFirstBlood || match.firstBloodSeconds < fastestFirstBlood.seconds) fastestFirstBlood = fbObj
      if (!pacifistLobby || match.firstBloodSeconds > pacifistLobby.seconds) pacifistLobby = fbObj
    }

    if (killer && victim && usableParticipant(killer) && usableParticipant(victim)) {
      const kKey = riotIdKey(killer.name)
      const vKey = riotIdKey(victim.name)
      const rKey = `${kKey}->${vKey}`
      const r = rivalryMap.get(rKey) || { killerKey: kKey, victimKey: vKey, killer: names.get(kKey) || killer.name, victim: names.get(vKey) || victim.name, count: 0 }
      r.count += 1
      rivalryMap.set(rKey, r)
    }

    for (const p of match.participants) {
      if (!usableParticipant(p)) continue
      const key = riotIdKey(p.name)
      const entry = playerMap.get(key) || {
        key,
        name: names.get(key) || p.name,
        games: 0,
        completed: 0,
        wins: 0,
        firstBloods: 0,
        firstDeaths: 0,
        fbCompleted: 0,
        fbWins: 0,
        fdCompleted: 0,
        fdWins: 0,
        pentakills: 0,
        kills: 0,
        killGames: 0,
        lateNightGames: 0,
        spellGames: 0,
        snowballGames: 0,
        exhaustGames: 0,
        clarityGames: 0,
        barrierGames: 0,
        itemGames: 0,
        heartsteels: 0,
        goldenSpatulas: 0,
      }

      entry.games += 1
      if (parts.hour >= 0 && parts.hour <= 4) entry.lateNightGames += 1
      if (typeof p.won === 'boolean') {
        entry.completed += 1
        if (p.won) entry.wins += 1
      }
      if (p.gotFirstBlood) {
        entry.firstBloods += 1
        if (typeof p.won === 'boolean') {
          entry.fbCompleted += 1
          if (p.won) entry.fbWins += 1
        }
      }
      if (p.wasFirstDeath) {
        entry.firstDeaths += 1
        if (typeof p.won === 'boolean') {
          entry.fdCompleted += 1
          if (p.won) entry.fdWins += 1
        }
      }

      const pentas = Number(p.pentakills || 0)
      entry.pentakills += pentas
      totalPentakills += pentas

      const { kills, deaths, assists } = extractScores(p)
      if (kills != null) {
        entry.kills += kills
        entry.killGames += 1
        totalKillsAll += kills
      }

      const spells = extractSpells(p)
      if (spells.length) {
        entry.spellGames += 1
        if (spells.some(s => /mark|snowball/i.test(s))) entry.snowballGames += 1
        if (spells.some(s => /exhaust/i.test(s))) entry.exhaustGames += 1
        if (spells.some(s => /clarity/i.test(s))) entry.clarityGames += 1
        if (spells.some(s => /barrier/i.test(s))) entry.barrierGames += 1
      }

      const items = extractItems(p)
      if (items.length) {
        entry.itemGames += 1
        if (hasItem(items, 994403, /golden spatula/i)) entry.goldenSpatulas += 1
        if (hasItem(items, 3084, /heartsteel/i)) entry.heartsteels += 1
      }

      playerMap.set(key, entry)
    }
  }

  // Regulars = players who show up regularly across the server
  const allPlayers = [...playerMap.values()]
  const regularThreshold = matches.length >= 100 ? 10 : (matches.length >= 25 ? 5 : 2)
  const regulars = allPlayers.filter(p => p.games >= regularThreshold)
  const regularKeys = new Set(regulars.map(p => p.key))

  // Pass 2: Squads, duos, meta, and single-game records scoped to regulars (with fallback)
  const exactSquadMap = new Map()
  const duoMap = new Map()
  const champMap = new Map()
  const augmentMap = new Map()

  for (const match of matches) {
    const parts = pacificParts(match.createdAt)
    const teams = new Map()
    for (const p of match.participants) {
      if (!usableParticipant(p)) continue
      const key = riotIdKey(p.name)
      const isRegular = regularKeys.size ? regularKeys.has(key) : true
      const { kills, deaths, assists } = extractScores(p)

      if (isRegular) {
        if (kills != null && (!killRecord || kills > killRecord.kills)) {
          killRecord = { player: names.get(key) || p.name, champion: p.champion || 'Unknown', kills, deaths, assists, dateLabel: parts.dateLabel, won: p.won }
        }
        if (assists != null && (!assistRecord || assists > assistRecord.assists)) {
          assistRecord = { player: names.get(key) || p.name, champion: p.champion || 'Unknown', kills, deaths, assists, dateLabel: parts.dateLabel, won: p.won }
        }
        if (deaths != null && (!deathRecord || deaths > deathRecord.deaths)) {
          deathRecord = { player: names.get(key) || p.name, champion: p.champion || 'Unknown', kills, deaths, assists, dateLabel: parts.dateLabel, won: p.won }
        }

        const champName = canonicalChampionName(p.champion)
        if (champName) {
          const c = champMap.get(champName) || { name: champName, games: 0, completed: 0, wins: 0 }
          c.games += 1
          if (typeof p.won === 'boolean') { c.completed += 1; if (p.won) c.wins += 1 }
          champMap.set(champName, c)
        }

        for (const aug of Array.isArray(p.augments) ? p.augments : []) {
          if (aug?.id == null) continue
          const a = augmentMap.get(aug.id) || { id: Number(aug.id), name: String(aug.name || `Augment ${aug.id}`), rarity: String(aug.rarity || 'kUnknown'), games: 0, completed: 0, wins: 0 }
          a.games += 1
          if (typeof p.won === 'boolean') { a.completed += 1; if (p.won) a.wins += 1 }
          augmentMap.set(aug.id, a)
        }

        if (p.team) {
          const list = teams.get(p.team) || []
          list.push({ key, won: p.won })
          teams.set(p.team, list)
        }
      }
    }

    for (const members of teams.values()) {
      const uniqueKeys = [...new Set(members.map(m => m.key))].sort()
      const teamWon = members.find(m => typeof m.won === 'boolean')?.won ?? null

      // Pairwise duos (every pair of regulars on the same team)
      for (let i = 0; i < uniqueKeys.length; i++) {
        for (let j = i + 1; j < uniqueKeys.length; j++) {
          const duoKey = `${uniqueKeys[i]}|${uniqueKeys[j]}`
          const d = duoMap.get(duoKey) || {
            players: [names.get(uniqueKeys[i]) || uniqueKeys[i], names.get(uniqueKeys[j]) || uniqueKeys[j]],
            games: 0, completed: 0, wins: 0,
          }
          d.games += 1
          if (typeof teamWon === 'boolean') { d.completed += 1; if (teamWon) d.wins += 1 }
          duoMap.set(duoKey, d)
        }
      }

      // Exact recurring squads of regulars (size 3..5)
      if (uniqueKeys.length >= 3) {
        const size = Math.min(5, uniqueKeys.length)
        const sKey = uniqueKeys.join('|')
        const s = exactSquadMap.get(sKey) || {
          size,
          members: uniqueKeys.map(k => names.get(k) || k),
          games: 0, completed: 0, wins: 0,
        }
        s.games += 1
        if (typeof teamWon === 'boolean') { s.completed += 1; if (teamWon) s.wins += 1 }
        exactSquadMap.set(sKey, s)
      }
    }
  }

  const formatSquad = s => s ? {
    size: s.size,
    members: s.members,
    games: s.games,
    completed: s.completed,
    wins: s.wins,
    losses: s.completed - s.wins,
    winRate: s.completed ? pct(s.wins, s.completed) : null,
  } : null

  const formatDuo = d => d ? {
    players: d.players,
    games: d.games,
    completed: d.completed,
    wins: d.wins,
    losses: d.completed - d.wins,
    winRate: d.completed ? pct(d.wins, d.completed) : null,
  } : null

  const allSquads = [...exactSquadMap.values()]
  const recurringSquads = allSquads.filter(s => s.games >= 2)
  const squadPool = recurringSquads.length ? recurringSquads : allSquads

  let biggestRecurringSquad = null
  for (const targetSize of [5, 4, 3]) {
    const matchesSize = squadPool.filter(s => s.size === targetSize).sort((a, b) => b.games - a.games || b.wins - a.wins)
    if (matchesSize.length) {
      biggestRecurringSquad = formatSquad(matchesSize[0])
      break
    }
  }

  const mostActiveSquad = formatSquad(
    [...squadPool].sort((a, b) => b.games - a.games || b.size - a.size)[0] || null,
  )

  const topSquads = [...squadPool]
    .sort((a, b) => b.games - a.games || b.size - a.size)
    .slice(0, 5)
    .map(formatSquad)

  const allDuos = [...duoMap.values()]
  const inseparableDuo = formatDuo([...allDuos].sort((a, b) => b.games - a.games || b.wins - a.wins)[0] || null)
  const duoMin = allDuos.some(d => d.completed >= 10) ? 10 : (allDuos.some(d => d.completed >= 5) ? 5 : 2)
  const qualDuos = allDuos.filter(d => d.completed >= duoMin)
  const totalDuoComp = allDuos.reduce((n, d) => n + d.completed, 0)
  const baseDuoWr = totalDuoComp ? allDuos.reduce((n, d) => n + d.wins, 0) / totalDuoComp : 0.5
  const duoWrScore = d => (d.wins + baseDuoWr * 10) / (d.completed + 10)
  const dreamTeamDuo = formatDuo([...qualDuos].sort((a, b) => duoWrScore(b) - duoWrScore(a) || b.completed - a.completed)[0] || null)
  const cursedDuo = formatDuo(
    [...qualDuos]
      .filter(d => !dreamTeamDuo || d.players.join('|') !== dreamTeamDuo.players.join('|'))
      .sort((a, b) => duoWrScore(a) - duoWrScore(b) || b.completed - a.completed)[0] || null,
  )

  const topRivalry = [...rivalryMap.values()]
    .filter(r => !regularKeys.size || regularKeys.has(r.killerKey) || regularKeys.has(r.victimKey))
    .sort((a, b) => b.count - a.count)[0] || null

  // Regular leaderboards (Bayesian adjusted rates matching FirstBlood.jsx)
  const regPool = regulars.length ? regulars : allPlayers
  const totalApp = regPool.reduce((n, p) => n + p.games, 0)
  const baseFb = totalApp ? regPool.reduce((n, p) => n + p.firstBloods, 0) / totalApp : 0.1
  const baseFd = totalApp ? regPool.reduce((n, p) => n + p.firstDeaths, 0) / totalApp : 0.1

  const topFirstBloods = [...regPool]
    .filter(p => p.firstBloods > 0)
    .map(p => ({ name: p.name, games: p.games, firstBloods: p.firstBloods, rate: pct(p.firstBloods, p.games), score: (p.firstBloods + baseFb * 10) / (p.games + 10) }))
    .sort((a, b) => b.firstBloods - a.firstBloods || b.score - a.score)
    .slice(0, 5)

  const topFirstDeaths = [...regPool]
    .filter(p => p.firstDeaths > 0)
    .map(p => ({ name: p.name, games: p.games, firstDeaths: p.firstDeaths, rate: pct(p.firstDeaths, p.games), score: Math.round(((p.firstDeaths + baseFd * 10) / (p.games + 10)) * 100) }))
    .sort((a, b) => b.score - a.score || b.firstDeaths - a.firstDeaths)
    .slice(0, 5)

  const pentakillLeaders = [...regPool]
    .filter(p => p.pentakills > 0)
    .sort((a, b) => b.pentakills - a.pentakills || b.games - a.games)
    .slice(0, 5)
    .map(p => ({ name: p.name, games: p.games, pentakills: p.pentakills }))

  const avgKillLeaders = [...regPool]
    .filter(p => p.killGames >= 5)
    .map(p => ({ name: p.name, games: p.killGames, totalKills: p.kills, avgKills: round1(p.kills / p.killGames) }))
    .sort((a, b) => b.avgKills - a.avgKills || b.games - a.games)
    .slice(0, 5)

  const exhaustOffenders = [...regPool]
    .filter(p => p.exhaustGames > 0)
    .map(p => ({ name: p.name, exhaustGames: p.exhaustGames, spellGames: p.spellGames, exhaustPct: pct(p.exhaustGames, p.spellGames) }))
    .sort((a, b) => b.exhaustGames - a.exhaustGames || b.exhaustPct - a.exhaustPct)
    .slice(0, 3)

  const clarityOffenders = [...regPool]
    .filter(p => p.clarityGames > 0)
    .map(p => ({ name: p.name, count: p.clarityGames, spellGames: p.spellGames, pct: pct(p.clarityGames, p.spellGames) }))
    .sort((a, b) => b.count - a.count || b.pct - a.pct)
    .slice(0, 3)

  const heartsteelAddicts = [...regPool]
    .filter(p => p.heartsteels > 0)
    .map(p => ({ name: p.name, count: p.heartsteels, itemGames: p.itemGames, pct: pct(p.heartsteels, p.itemGames) }))
    .sort((a, b) => b.count - a.count || b.pct - a.pct)
    .slice(0, 3)

  const spatulaAddicts = [...regPool]
    .filter(p => p.goldenSpatulas > 0)
    .sort((a, b) => b.goldenSpatulas - a.goldenSpatulas)
    .slice(0, 3)
    .map(p => ({ name: p.name, count: p.goldenSpatulas }))

  const mostPlayedChampions = [...champMap.values()]
    .sort((a, b) => b.games - a.games || b.wins - a.wins)
    .slice(0, 5)
    .map(c => ({ name: c.name, games: c.games, wins: c.wins, losses: c.completed - c.wins, winRate: c.completed ? pct(c.wins, c.completed) : null }))

  const mostPickedAugments = [...augmentMap.values()]
    .sort((a, b) => b.games - a.games || b.wins - a.wins)
    .slice(0, 4)
    .map(a => ({ id: a.id, name: a.name, rarity: a.rarity, games: a.games, wins: a.wins, winRate: a.completed ? pct(a.wins, a.completed) : null }))

  // Superlatives
  const biggestGrinder = [...regPool].sort((a, b) => b.games - a.games)[0] || null
  const nightOwl = [...regPool]
    .filter(p => p.lateNightGames >= 3)
    .map(p => ({ name: p.name, lateNightGames: p.lateNightGames, games: p.games, pct: pct(p.lateNightGames, p.games) }))
    .sort((a, b) => b.pct - a.pct || b.lateNightGames - a.lateNightGames)[0] || null
  const theGhost = [...regPool]
    .map(p => {
      const bystander = Math.max(0, p.games - p.firstBloods - p.firstDeaths)
      return { name: p.name, games: p.games, bystanderPct: pct(bystander, p.games) }
    })
    .sort((a, b) => b.bystanderPct - a.bystanderPct || b.games - a.games)[0] || null
  const wrMin = regPool.some(p => p.completed >= 15) ? 15 : 5
  const winRateKing = [...regPool]
    .filter(p => p.completed >= wrMin)
    .map(p => ({ name: p.name, games: p.completed, wins: p.wins, winRate: pct(p.wins, p.completed) }))
    .sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0] || null
  const clutchFactor = [...regPool]
    .filter(p => p.fbCompleted >= 4)
    .map(p => ({ name: p.name, fbGames: p.fbCompleted, wins: p.fbWins, winRate: pct(p.fbWins, p.fbCompleted) }))
    .sort((a, b) => b.winRate - a.winRate || b.fbGames - a.fbGames)[0] || null
  const tiltProof = [...regPool]
    .filter(p => p.fdCompleted >= 4)
    .map(p => ({ name: p.name, fdGames: p.fdCompleted, wins: p.fdWins, winRate: pct(p.fdWins, p.fdCompleted) }))
    .sort((a, b) => b.winRate - a.winRate || b.fdGames - a.fdGames)[0] || null
  const snowballLoyalist = [...regPool]
    .filter(p => p.spellGames >= 8)
    .map(p => ({ name: p.name, snowballGames: p.snowballGames, spellGames: p.spellGames, pct: pct(p.snowballGames, p.spellGames) }))
    .sort((a, b) => b.pct - a.pct || b.snowballGames - a.snowballGames)[0] || null

  const avgSec = trackedDurationGames ? trackedDurationSec / trackedDurationGames : DEFAULT_MATCH_MINUTES * 60
  const estimatedTotalSec = trackedDurationSec + (matches.length - trackedDurationGames) * avgSec
  const busiestMonth = [...months].sort((a, b) => b.games - a.games)[0]
  const busiestDay = [...dayMap.values()].sort((a, b) => b.games - a.games)[0]
  let peakHourIdx = 0
  for (let h = 1; h < 24; h++) {
    if (hourCounts[h] > hourCounts[peakHourIdx]) peakHourIdx = h
  }

  return {
    year: WRAPPED_YEAR,
    mode: 'squad',
    locked: isLocked(nowMs),
    lockAt: WRAPPED_LOCK_MS,
    lockLabel: WRAPPED_LOCK_LABEL,
    hasData: true,
    overview: {
      totalMatches: matches.length,
      completedMatches,
      uniquePlayers: allPlayers.length,
      regularCount: regulars.length,
      estimatedHours: round1(estimatedTotalSec / 3600),
      totalFirstBloods,
      totalPentakills,
      totalKills: totalKillsAll,
      busiestMonth,
      busiestDay,
      peakHour: { hour: peakHourIdx, label: formatHour(peakHourIdx), games: hourCounts[peakHourIdx] },
      months,
      regularRoster: [...regPool]
        .sort((a, b) => b.games - a.games)
        .slice(0, 12)
        .map(p => ({ name: p.name, games: p.games, wins: p.wins, losses: p.completed - p.wins, winRate: p.completed ? pct(p.wins, p.completed) : null })),
    },
    squads: {
      biggestRecurringSquad,
      mostActiveSquad,
      topSquads,
      inseparableDuo,
      dreamTeamDuo,
      cursedDuo,
      topRivalry: topRivalry ? { killer: topRivalry.killer, victim: topRivalry.victim, count: topRivalry.count } : null,
    },
    executioners: {
      topFirstBloods,
      fastestFirstBlood,
    },
    hallOfShame: {
      topFirstDeaths,
      fastestFirstDeath: fastestFirstBlood,
      pacifistLobby,
    },
    popOffs: {
      pentakillLeaders,
      killRecord,
      assistRecord,
      deathRecord,
      avgKillLeaders,
    },
    meta: {
      mostPlayedChampions,
      mostPickedAugments,
      exhaustOffenders,
      clarityOffenders,
      heartsteelAddicts,
      spatulaAddicts,
    },
    superlatives: {
      biggestGrinder: biggestGrinder ? { name: biggestGrinder.name, games: biggestGrinder.games } : null,
      nightOwl,
      theGhost,
      winRateKing,
      clutchFactor,
      tiltProof,
      snowballLoyalist,
    },
  }
}

module.exports = {
  WRAPPED_YEAR,
  WRAPPED_START_MS,
  WRAPPED_LOCK_MS,
  WRAPPED_LOCK_LABEL,
  isLocked,
  formatClock,
  buildPlayerWrapped,
  buildSquadWrapped,
}
