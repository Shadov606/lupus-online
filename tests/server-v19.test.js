const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildRoles,
  validateNightSubmission,
  resolveNight,
  chatForPlayer,
  privateChatForPlayer,
  publicState,
  copyMythomaniacRole
} = require('../server');

function makePlayer(id, role, alive = true) {
  return {
    id,
    name: id,
    role,
    alive,
    waiting: false,
    lover: role === 'lover',
    powerUsed: false,
    cursedPending: false
  };
}

function makeSplitHouseRoom() {
  const players = [
    makePlayer('Anna', 'lover'),
    makePlayer('Bruno', 'lover'),
    makePlayer('Lupo', 'wolf'),
    makePlayer('Carla', 'villager'),
    makePlayer('Dario', 'villager'),
    makePlayer('Elena', 'villager')
  ];
  return {
    settings: { wolves: 1, villagers: 3, roles: {}, lovers: true },
    players,
    lovers: ['Anna', 'Bruno'],
    phase: 'night',
    nightNumber: 1,
    dayNumber: 0,
    winner: null,
    nightSubmissions: {
      Anna: { type: 'loverSleep', target: 'Anna' },
      Bruno: { type: 'loverSleep', target: 'Bruno' },
      Lupo: { type: 'wolfKill', target: 'Anna' }
    },
    votes: {},
    restartVotes: {},
    insights: {},
    judgeExcludedCandidates: [],
    judgeRerollRequestedBy: null,
    lastNightSummary: '',
    lastVoteSummary: '',
    chat: []
  };
}

test('gli Innamorati occupano due carte esclusive aggiuntive', () => {
  const room = {
    settings: { wolves: 1, villagers: 2, roles: { seer: true }, lovers: true },
    players: Array.from({ length: 6 }, (_, index) => makePlayer(String(index), null))
  };
  const roles = buildRoles(room);
  assert.equal(roles.length, 6);
  assert.equal(roles.filter(role => role === 'lover').length, 2);
  assert.equal(roles.filter(role => role === 'wolf').length, 1);
  assert.equal(roles.filter(role => role === 'seer').length, 1);
  assert.equal(roles.filter(role => role === 'villager').length, 2);
});

test('due scelte diverse degli Innamorati vengono entrambe accettate', () => {
  const room = makeSplitHouseRoom();
  delete room.nightSubmissions.Anna;
  assert.doesNotThrow(() => validateNightSubmission(
    room,
    room.players.find(player => player.id === 'Anna'),
    { type: 'loverSleep', target: 'Anna' }
  ));
});

test('con due case diverse il server sorteggia realmente fra entrambe', () => {
  const chosenHomes = new Set();
  for (let run = 0; run < 80; run += 1) {
    const room = makeSplitHouseRoom();
    resolveNight(room);
    const insight = room.insights.Anna?.text || '';
    if (insight.includes('Anna')) chosenHomes.add('Anna');
    if (insight.includes('Bruno')) chosenHomes.add('Bruno');
    assert.match(insight, /scelto casualmente la casa di (Anna|Bruno)/);
  }
  assert.deepEqual([...chosenHomes].sort(), ['Anna', 'Bruno']);
});

test('le chat generale, morti, Innamorati e Lupi restano separate', () => {
  const loverA = makePlayer('Anna', 'lover');
  const loverB = makePlayer('Bruno', 'lover');
  const wolf = makePlayer('Lupo', 'wolf');
  const loneWolf = makePlayer('Solitario', 'loneWolf');
  const villager = makePlayer('Carla', 'villager');
  const dead = makePlayer('Dario', 'villager', false);
  const room = {
    lovers: ['Anna', 'Bruno'],
    players: [loverA, loverB, wolf, loneWolf, villager, dead],
    chat: [
      { id: '1', channel: 'alive', text: 'generale' },
      { id: '2', channel: 'dead', text: 'morti' },
      { id: '3', channel: 'lovers', text: 'cuori' },
      { id: '4', channel: 'wolves', text: 'branco' }
    ]
  };

  assert.deepEqual(chatForPlayer(room, villager).map(message => message.channel), ['alive']);
  assert.deepEqual(chatForPlayer(room, dead).map(message => message.channel), ['alive', 'dead']);
  assert.deepEqual(privateChatForPlayer(room, loverA).messages.map(message => message.channel), ['lovers']);
  assert.equal(privateChatForPlayer(room, loverA).canSend, true);
  assert.deepEqual(privateChatForPlayer(room, wolf).messages.map(message => message.channel), ['wolves']);
  assert.equal(privateChatForPlayer(room, wolf).canSend, true);
  assert.deepEqual(privateChatForPlayer(room, loneWolf).messages.map(message => message.channel), ['wolves']);
  assert.equal(privateChatForPlayer(room, loneWolf).canSend, false);
  assert.equal(privateChatForPlayer(room, villager), null);
});

test('il Mitomane copia esattamente qualsiasi carta senza consumarne il potere', () => {
  const roles = [
    'wolf', 'alphaWolf', 'loneWolf', 'villager', 'lover', 'seer', 'guard', 'medium',
    'jester', 'mythomaniac', 'baron', 'archivist', 'judge', 'mask', 'cursed'
  ];

  for (const role of roles) {
    const mythomaniac = makePlayer('Mito', 'mythomaniac');
    mythomaniac.powerUsed = true;
    mythomaniac.maskTarget = 'vecchio-obiettivo';
    const target = makePlayer('Bersaglio', role);
    target.maskTarget = role === 'mask' ? 'obiettivo-della-maschera' : null;
    const room = { nightNumber: 1, insights: {} };

    const copiedRole = copyMythomaniacRole(room, mythomaniac, target);

    assert.equal(copiedRole, role);
    assert.equal(mythomaniac.role, role);
    assert.equal(mythomaniac.powerUsed, false);
    assert.equal(mythomaniac.maskTarget, role === 'mask' ? 'obiettivo-della-maschera' : null);
    assert.equal(target.role, role);
    assert.match(room.insights.Mito.text, new RegExp(`ora sei`));
  }
});

test('prima della scelta il Mitomane vede i nomi ma non i ruoli degli altri', () => {
  const mythomaniac = makePlayer('Mito', 'mythomaniac');
  const target = makePlayer('Segreto', 'alphaWolf');
  const room = {
    code: 'TEST1', hostId: mythomaniac.id,
    settings: { wolves: 0, villagers: 2, roles: {}, lovers: false },
    started: true, phase: 'night', nightNumber: 1, dayNumber: 0, winner: null,
    players: [mythomaniac, target], lovers: [], nightSubmissions: {}, votes: {}, restartVotes: {},
    lastNightSummary: '', lastVoteSummary: '', lastNotice: null, chat: [], insights: {},
    judgeRerollRequestedBy: null, judgeExcludedCandidates: []
  };

  const visiblePlayers = publicState(room, mythomaniac.id).players;
  assert.deepEqual(visiblePlayers.map(player => player.name), ['Mito', 'Segreto']);
  assert.equal(visiblePlayers.some(player => Object.hasOwn(player, 'role')), false);
});

test('la risoluzione notturna trasforma davvero il Mitomane nel ruolo scelto', () => {
  const mythomaniac = makePlayer('Mito', 'mythomaniac');
  const guard = makePlayer('Guardia', 'guard');
  const wolf = makePlayer('Lupo', 'wolf');
  const villagers = ['A', 'B', 'C'].map(name => makePlayer(name, 'villager'));
  const room = {
    players: [mythomaniac, guard, wolf, ...villagers], lovers: [],
    phase: 'night', nightNumber: 1, dayNumber: 0, winner: null,
    nightSubmissions: {
      Mito: { type: 'mythCopy', target: 'Guardia' },
      Guardia: { type: 'guard', target: 'A' },
      Lupo: { type: 'wolfKill', target: 'A' },
      A: { type: 'sleep' }, B: { type: 'sleep' }, C: { type: 'sleep' }
    },
    votes: {}, restartVotes: {}, insights: {}, judgeExcludedCandidates: [],
    judgeRerollRequestedBy: null, lastNightSummary: '', lastVoteSummary: '', chat: []
  };

  resolveNight(room);

  assert.equal(mythomaniac.role, 'guard');
  assert.equal(mythomaniac.powerUsed, false);
  assert.equal(room.phase, 'day');
  assert.match(room.insights.Mito.text, /ora sei Guardia/);
});
