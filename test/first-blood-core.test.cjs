const test = require('node:test')
const assert = require('node:assert/strict')
const { mergeRecords, normalizeAnonymousParticipants, publicParticipant, validateRecord } = require('../netlify/functions/first-blood-core.cjs')

const record = overrides => ({
  id:'5637955917', queueId:2400, createdAt:Date.now(), player:'Eriseths#NA1',
  participants:[
    { name:'Eriseths#NA1', champion:'Mel', kills:10, pentakills:0, gotFirstBlood:false, wasFirstDeath:false },
    { name:'Clemont#NA1', champion:'TahmKench', kills:5, pentakills:0, gotFirstBlood:true, wasFirstDeath:false },
  ],
  ...overrides,
})

test('accepts a well-formed Mayhem match', () => assert.equal(validateRecord(record()), null))
test('rejects an untracked queue', () => assert.match(validateRecord(record({ queueId:450 })), /queue 2400/))
test('rejects blank participant identities', () => assert.match(validateRecord(record({ participants:[{ name:'', champion:'Mel' }] })), /participant/i))
test('accepts and labels anonymous participants without creating a shared identity', () => {
  const value = record({ participants:[
    ...record().participants,
    { name:'Hidden Summoner', hasRiotId:false, participantId:3, champion:'Lux', kills:2, gotFirstBlood:false, wasFirstDeath:true },
    { name:'Another Hidden Summoner', hasRiotId:false, participantId:4, champion:'Jinx', kills:4, gotFirstBlood:false, wasFirstDeath:false },
  ] })
  normalizeAnonymousParticipants(value)
  assert.deepEqual(value.participants.slice(2).map(player=>player.name), ['Unknown Player 1','Unknown Player 2'])
  assert.equal(validateRecord(value), null)
})
test('browser participant records retain statistics but omit unused raw game data', () => {
  const participant = publicParticipant({
    name:'Eriseths#NA1', hasRiotId:true, champion:'Zilean', team:'ORDER', kills:12,
    pentakills:1, gotFirstBlood:true, wasFirstDeath:false, won:true,
    augments:[{id:101,order:1,name:'Test Augment',rarity:'kGold',icon:'101.png'}],
    items:[{itemID:3089}], runes:{primaryRuneTree:{displayName:'Sorcery'}}, scores:{assists:20},
  })
  assert.equal(participant.kills, 12)
  assert.equal(participant.augments[0].name, 'Test Augment')
  assert.equal('items' in participant, false)
  assert.equal('runes' in participant, false)
  assert.equal('scores' in participant, false)
})
test('rejects multiple first-blood killers', () => {
  const participants = record().participants.map(player => ({ ...player, gotFirstBlood:true }))
  assert.match(validateRecord(record({ participants })), /first-blood/)
})
test('accepts valid ordered Mayhem augments', () => {
  const value = record()
  value.participants[0].augments = [
    { id:1154, order:1, name:"Urf's Champion", rarity:'kPrismatic', icon:'1154.png' },
    { id:1097, order:2, name:'Witchful Thinking', rarity:'kSilver', icon:'1097.png' },
  ]
  assert.equal(validateRecord(value), null)
})
test('rejects duplicate augment selection order', () => {
  const value = record()
  value.participants[0].augments = [
    { id:1154, order:1, name:"Urf's Champion", rarity:'kPrismatic' },
    { id:1097, order:1, name:'Witchful Thinking', rarity:'kSilver' },
  ]
  assert.equal(validateRecord(value), 'Duplicate participant augment')
})
test('duplicate perspectives keep the highest counters and advanced snapshot', () => {
  const oldPlayers = record().participants
  oldPlayers[0].augments = [{ id:1154, order:1, name:"Urf's Champion", rarity:'kPrismatic' }]
  const old = record({ liveData:{ gameTime:100 }, participants:oldPlayers })
  const nextPlayers = record().participants.map((player, index) => ({ ...player, kills:index ? 9 : 11 }))
  const next = record({ liveData:{ gameTime:900 }, participants:nextPlayers })
  const merged = mergeRecords(old, next)
  assert.equal(merged.liveData.gameTime, 900)
  assert.equal(merged.participants.find(player => player.name === 'Clemont#NA1').kills, 9)
  assert.equal(merged.participants.find(player => player.name === 'Eriseths#NA1').augments[0].id, 1154)
})
test('merge preserves captured win/loss outcomes even when a later snapshot missed GameEnd', () => {
  const withOutcome = record({
    win:true, winningTeam:'ORDER', liveData:{ gameTime:890 },
    participants:record().participants.map((player, index) => ({ ...player, won:index === 0 })),
  })
  const missingOutcome = record({
    win:null, winningTeam:null, liveData:{ gameTime:900 },
    participants:record().participants.map(player => ({ ...player, won:null })),
  })
  const merged = mergeRecords(withOutcome, missingOutcome)
  assert.equal(merged.win, true)
  assert.equal(merged.winningTeam, 'ORDER')
  assert.equal(merged.participants.find(player => player.name === 'Eriseths#NA1').won, true)
  assert.equal(merged.participants.find(player => player.name === 'Clemont#NA1').won, false)
})
