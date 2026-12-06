import test from 'node:test'
import assert from 'node:assert/strict'
import { rankChampions } from '../src/lib/championRankings.js'

const game = (champion, won, augments) => ({ p: { champion, won, augments } })

test('ranks completed games by most played, breaks ties by win rate, merges client aliases, and respects limit', () => {
  const matches = [
    game('Ashe', false), game('Ashe', true), game('Ashe', false),
    game('MonkeyKing', true), game('Wukong', true),
    game('Lux', true), game('Lux', false),
    game('Ahri', true),
    game('Bard', false),
    game('Jinx', false),
    game('Zed', false),
    game('Unknown', true), game('Ashe', null),
  ]

  const ranked = rankChampions(matches)
  // Ashe (3G, 1W-2L, 33%) -> Wukong (2G, 2W-0L, 100%) -> Lux (2G, 1W-1L, 50%)
  // -> Ahri (1G, 100%) -> Bard (1G, 0%) -> Jinx (1G, 0%); Zed truncated by default limit of 6
  assert.deepEqual(ranked.map(c => c.name), ['Ashe', 'Wukong', 'Lux', 'Ahri', 'Bard', 'Jinx'])
  assert.equal(ranked[0].games, 3)
  assert.equal(ranked[0].wins, 1)
  assert.equal(ranked[0].losses, 2)
  assert.equal(ranked[0].winRate, 33)
  assert.equal(ranked[1].games, 2)
  assert.equal(ranked[1].winRate, 100)
  assert.match(ranked[1].portrait, /\/62\.png$/)

  const all = rankChampions(matches, { limit: Infinity })
  assert.equal(all.length, 7)
  assert.equal(all[6].name, 'Zed')
})

test('counts augment wins and losses only on the selected champion and keeps three winning picks', () => {
  const picks = ['A', 'B', 'C', 'D', 'E'].map((name, id) => ({ id: id + 1, name, rarity: id === 0 ? 'kPrismatic' : 'kGold' }))
  const ranked = rankChampions([
    game('Lux', true, picks.slice(0, 4)), game('Lux', true, [picks[0]]),
    game('Lux', false, [picks[0], picks[1], picks[4]]), game('Lux', true),
    game('Ahri', true, [picks[4]]),
  ])
  const lux = ranked.find(c => c.name === 'Lux')
  assert.equal(lux.games, 4)
  assert.equal(lux.winRate, 75)
  assert.deepEqual(lux.augments.map(a => [a.name, a.wins, a.losses, a.games, a.rarity]), [
    ['A', 2, 1, 3, 'kPrismatic'],
    ['C', 1, 0, 1, 'kGold'],
    ['D', 1, 0, 1, 'kGold'],
  ])
})

test('handles empty or missing match lists cleanly', () => {
  assert.deepEqual(rankChampions([]), [])
  assert.deepEqual(rankChampions(undefined), [])
})
