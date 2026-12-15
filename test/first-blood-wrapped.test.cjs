const test = require('node:test')
const assert = require('node:assert/strict')
const {
  WRAPPED_START_MS,
  WRAPPED_LOCK_MS,
  isLocked,
  buildPlayerWrapped,
  buildSquadWrapped,
} = require('../netlify/functions/first-blood-wrapped-stats.cjs')

function makeMatch(id, {
  createdAt = Date.parse('2026-08-22T20:00:00-07:00'),
  gameTime = 1100,
  fbSeconds = 65,
  win = true,
  teamOrder = ['Eriseths#NA1', 'Revelations#NA2', 'Droolo#NA1', 'Gothams Batman#NA1', 'senorBurrrito#420'],
  teamChaos = ['Enemy1#NA1', 'Enemy2#NA1', 'Enemy3#NA1', 'Enemy4#NA1', 'Enemy5#NA1'],
  fbKiller = 'Eriseths#NA1',
  fbVictim = 'Enemy1#NA1',
  erisOverrides = {},
  extraParticipants = {},
} = {}) {
  const buildPlayer = (name, team) => {
    const isEris = name === 'Eriseths#NA1'
    const base = {
      name,
      hasRiotId: true,
      champion: isEris ? 'Mel' : 'Jinx',
      team,
      won: typeof win === 'boolean' ? (team === 'ORDER' ? win : !win) : null,
      gotFirstBlood: name === fbKiller,
      wasFirstDeath: name === fbVictim,
      kills: isEris ? 15 : 8,
      pentakills: 0,
      scores: { kills: isEris ? 15 : 8, deaths: 6, assists: 18 },
      summonerSpells: {
        summonerSpellOne: { displayName: 'Flash' },
        summonerSpellTwo: { displayName: 'Mark' },
      },
      items: [{ itemID: 3084, displayName: 'Heartsteel' }],
      augments: isEris
        ? [{ id: 1154, order: 1, name: "Urf's Champion", rarity: 'kPrismatic', icon: '1154.png' }]
        : [],
    }
    return {
      ...base,
      ...(isEris ? erisOverrides : {}),
      ...(extraParticipants[name] || {}),
    }
  }

  return {
    match_id: String(id),
    game_created_at: createdAt,
    match_data: {
      id: String(id),
      queueId: 2400,
      createdAt,
      win,
      winningTeam: win === true ? 'ORDER' : win === false ? 'CHAOS' : null,
      liveData: { gameTime },
      firstBlood: {
        timestamp: fbSeconds * 1000,
        killer: { name: fbKiller, champion: fbKiller === 'Eriseths#NA1' ? 'Mel' : 'Fiora' },
        victim: { name: fbVictim, champion: fbVictim === 'Eriseths#NA1' ? 'Annie' : 'Lux' },
      },
      participants: [
        ...teamOrder.map(n => buildPlayer(n, 'ORDER')),
        ...teamChaos.map(n => buildPlayer(n, 'CHAOS')),
      ],
    },
  }
}

test('enforces 2026 Jan 1 through Dec 20 11:59 PM PT lock-in window', () => {
  assert.equal(isLocked(Date.parse('2026-12-14T22:00:00-08:00')), false)
  assert.equal(isLocked(WRAPPED_LOCK_MS), true)
  assert.equal(isLocked(Date.parse('2026-12-21T00:00:00-08:00')), true)

  const matches = [
    makeMatch(1, { createdAt: WRAPPED_START_MS - 1000 }),
    makeMatch(2, { createdAt: Date.parse('2026-12-20T23:59:00-08:00') }),
    makeMatch(3, { createdAt: Date.parse('2026-12-21T00:01:00-08:00') }),
  ]

  const wrapped = buildPlayerWrapped(matches, 'Eriseths#NA1', { nowMs: Date.parse('2026-12-14T22:00:00-08:00') })
  assert.equal(wrapped.locked, false)
  assert.equal(wrapped.volume.games, 1)

  const lockedWrapped = buildPlayerWrapped(matches, 'Eriseths#NA1', { nowMs: Date.parse('2026-12-21T09:00:00-08:00') })
  assert.equal(lockedWrapped.locked, true)
  assert.equal(lockedWrapped.volume.games, 1)
})

test('computes personal wrapped stats, recurring squads, biggest squad, augments, and ignores short early polls for stomp', () => {
  const baseTs = Date.parse('2026-08-22T20:00:00-07:00')
  const matches = [
    // 3 games with 5-stack
    makeMatch(101, { createdAt: baseTs, gameTime: 90, fbSeconds: 42, win: true }), // 90s early poll shouldn't count as shortest stomp
    makeMatch(102, { createdAt: baseTs + 25 * 60_000, gameTime: 720, fbSeconds: 58, win: true, erisOverrides: { pentakills: 1, scores: { kills: 31, deaths: 9, assists: 20 } } }),
    makeMatch(103, { createdAt: baseTs + 55 * 60_000, gameTime: 1500, fbSeconds: 95, win: false, fbKiller: 'Enemy1#NA1', fbVictim: 'Eriseths#NA1', erisOverrides: { champion: 'Milio' } }),
    // 4 games with a 3-stack (more frequent exact stack, smaller size)
    makeMatch(104, { createdAt: baseTs + 86400_000, gameTime: 980, teamOrder: ['Eriseths#NA1', 'Revelations#NA2', 'Droolo#NA1', 'Random1#NA1', 'Random2#NA1'], win: true }),
    makeMatch(105, { createdAt: baseTs + 86400_000 + 25 * 60_000, gameTime: 960, teamOrder: ['Eriseths#NA1', 'Revelations#NA2', 'Droolo#NA1', 'Random3#NA1', 'Random4#NA1'], win: true }),
    makeMatch(106, { createdAt: baseTs + 86400_000 + 50 * 60_000, gameTime: 940, teamOrder: ['Eriseths#NA1', 'Revelations#NA2', 'Droolo#NA1', 'Random5#NA1', 'Random6#NA1'], win: false, erisOverrides: { champion: 'Milio' } }),
    makeMatch(107, { createdAt: baseTs + 86400_000 + 75 * 60_000, gameTime: 920, teamOrder: ['Eriseths#NA1', 'Revelations#NA2', 'Droolo#NA1', 'Random7#NA1', 'Random8#NA1'], win: false, erisOverrides: { champion: 'Milio' } }),
  ]

  const wrapped = buildPlayerWrapped(matches, 'Eriseths#NA1')
  assert.equal(wrapped.hasData, true)
  assert.equal(wrapped.volume.games, 7)
  assert.equal(wrapped.volume.wins, 4)
  assert.equal(wrapped.volume.losses, 3)
  assert.equal(wrapped.firstBlood.fastestFB.timeLabel, '0:42')
  assert.equal(wrapped.firstBlood.fastestFD.timeLabel, '1:35')
  assert.equal(wrapped.peaks.shortestStomp.seconds, 720)
  assert.equal(wrapped.peaks.longestGame.seconds, 1500)
  assert.equal(wrapped.peaks.bestKillGame.kills, 31)
  assert.equal(wrapped.peaks.pentakills.total, 1)
  assert.equal(wrapped.mayhem.prismatic.picks, 7)
  assert.equal(wrapped.mayhem.topAugments[0].name, "Urf's Champion")
  assert.equal(wrapped.mayhem.heartsteels, 7)
  assert.equal(wrapped.champions.pocketPick.name, 'Mel')
  assert.equal(wrapped.champions.interventionPick.name, 'Milio')

  // Most played exact stack = 3-stack (4 games), biggest recurring squad = 5-stack (3 games)
  assert.equal(wrapped.squad.mostPlayedStack.size, 3)
  assert.equal(wrapped.squad.mostPlayedStack.games, 4)
  assert.equal(wrapped.squad.biggestRecurringSquad.size, 5)
  assert.equal(wrapped.squad.biggestRecurringSquad.games, 3)
  assert.equal(wrapped.squad.rideOrDie.games, 7)
  assert.ok(wrapped.archetype.title.length > 0)
})

test('computes squad wrapped awards, biggest squad, inseparable duo, and hall of shame', () => {
  const baseTs = Date.parse('2026-08-22T20:00:00-07:00')
  const matches = [
    makeMatch(201, { createdAt: baseTs, fbSeconds: 40, fbKiller: 'EnemyA#NA1', fbVictim: 'senorBurrrito#420', teamChaos: ['EnemyA#NA1', 'EnemyB#NA1', 'EnemyC#NA1', 'EnemyD#NA1', 'EnemyE#NA1'], win: true }),
    makeMatch(202, { createdAt: baseTs + 30 * 60_000, fbSeconds: 310, fbKiller: 'Revelations#NA2', fbVictim: 'EnemyF#NA1', teamChaos: ['EnemyF#NA1', 'EnemyG#NA1', 'EnemyH#NA1', 'EnemyI#NA1', 'EnemyJ#NA1'], win: true }),
    makeMatch(203, { createdAt: baseTs + 60 * 60_000, fbSeconds: 70, fbKiller: 'EnemyK#NA1', fbVictim: 'senorBurrrito#420', teamChaos: ['EnemyK#NA1', 'EnemyL#NA1', 'EnemyM#NA1', 'EnemyN#NA1', 'EnemyO#NA1'], win: false }),
    makeMatch(204, { createdAt: baseTs + 90 * 60_000, teamOrder: ['Eriseths#NA1', 'Revelations#NA2', 'Droolo#NA1', 'Random1#NA1', 'Random2#NA1'], teamChaos: ['EnemyP#NA1', 'EnemyQ#NA1', 'EnemyR#NA1', 'EnemyS#NA1', 'EnemyT#NA1'], win: true }),
    makeMatch(205, { createdAt: baseTs + 120 * 60_000, teamOrder: ['Eriseths#NA1', 'Revelations#NA2', 'Droolo#NA1', 'Random3#NA1', 'Random4#NA1'], teamChaos: ['EnemyU#NA1', 'EnemyV#NA1', 'EnemyW#NA1', 'EnemyX#NA1', 'EnemyY#NA1'], win: true }),
  ]

  const squad = buildSquadWrapped(matches)
  assert.equal(squad.hasData, true)
  assert.equal(squad.overview.totalMatches, 5)
  assert.equal(squad.squads.biggestRecurringSquad.size, 5)
  assert.equal(squad.squads.biggestRecurringSquad.games, 3)
  assert.equal(squad.squads.inseparableDuo.games, 5)
  assert.equal(squad.executioners.fastestFirstBlood.timeLabel, '0:40')
  assert.equal(squad.hallOfShame.pacifistLobby.timeLabel, '5:10')
  assert.equal(squad.hallOfShame.topFirstDeaths[0].name, 'senorBurrrito#420')
})

test('handles players with zero 2026 matches gracefully', () => {
  const res = buildPlayerWrapped([], 'Nobody#NA1')
  assert.equal(res.hasData, false)
  assert.equal(res.games, 0)
})

test('merges Mega Gnar into Gnar and returns null winRate when outcomes are untracked', () => {
  const matches = [
    makeMatch(301, { win: null, erisOverrides: { champion: 'Gnar' } }),
    makeMatch(302, { win: null, erisOverrides: { champion: 'Mega Gnar' } }),
  ]
  const wrapped = buildPlayerWrapped(matches, 'Eriseths#NA1')
  assert.equal(wrapped.champions.uniqueCount, 1)
  assert.equal(wrapped.champions.topChampions[0].name, 'Gnar')
  assert.equal(wrapped.champions.topChampions[0].games, 2)
  assert.equal(wrapped.volume.winRate, null)
  assert.equal(wrapped.squad.rideOrDie.winRate, null)
  assert.equal(wrapped.squad.biggestRecurringSquad.winRate, null)
})
