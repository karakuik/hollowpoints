import test from 'node:test'
import assert from 'node:assert/strict'
import { rankChampions } from '../src/lib/championRankings.js'

const game = (champion, won, augments) => ({ p: { champion, won, augments } })

test('ranks completed games by raw win rate, merges client aliases and limits results to five', () => {
  const ranked = rankChampions([
    game('MonkeyKing', true), game('Wukong', true), game('Ahri', true),
    game('Ashe', false), game('Bard', false), game('Lux', false), game('Zed', false),
    game('Unknown', true), game('Ashe', null),
  ])
  assert.deepEqual(ranked.map(c => c.name), ['Wukong', 'Ahri', 'Ashe', 'Bard', 'Lux'])
  assert.equal(ranked[0].games, 2)
  assert.match(ranked[0].portrait, /\/62\.png$/)
  assert.equal(ranked[2].games, 1)
})

test('counts augment wins and losses only on the selected champion and keeps three winning picks', () => {
  const picks = ['A', 'B', 'C', 'D', 'E'].map((name, id) => ({ id: id + 1, name }))
  const ranked = rankChampions([
    game('Lux', true, picks.slice(0, 4)), game('Lux', true, [picks[0]]),
    game('Lux', false, [picks[0], picks[1], picks[4]]), game('Lux', true),
    game('Ahri', true, [picks[4]]),
  ])
  const lux = ranked.find(c => c.name === 'Lux')
  assert.equal(lux.games, 4)
  assert.deepEqual(lux.augments.map(a => [a.name, a.wins, a.games]), [['A', 2, 3], ['C', 1, 1], ['D', 1, 1]])
})
