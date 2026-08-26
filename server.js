const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { randomInt } = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public'), {
  etag: false,
  maxAge: 0,
  setHeaders: res => res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')
}));

const rooms = new Map();
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BASE_OPTIONAL_ROLES = ['seer', 'guard', 'medium', 'jester'];
const EXTRA_VILLAGE_ROLES = ['mythomaniac', 'baron', 'archivist', 'judge', 'mask', 'cursed'];
const EXTRA_WOLF_ROLES = ['alphaWolf', 'loneWolf'];
const OPTIONAL_ROLES = [...BASE_OPTIONAL_ROLES, ...EXTRA_VILLAGE_ROLES, ...EXTRA_WOLF_ROLES];
const WOLF_ROLES = ['wolf', ...EXTRA_WOLF_ROLES];
const ROLE_LABELS = {
  wolf: 'Lupo Mannaro', alphaWolf: 'Lupo Alfa', loneWolf: 'Lupo Solitario', villager: 'Contadino', lover: 'Innamorato',
  seer: 'Veggente', guard: 'Guardia', medium: 'Medium', jester: 'Giullare', mythomaniac: 'Mitomane',
  baron: 'Baron Samedi', archivist: 'Archivista', judge: 'Giudice', mask: 'Maschera', cursed: 'Maledetto'
};

function makeCode() {
  let code = '';
  do {
    code = Array.from({ length: 5 }, () => ROOM_CHARS[randomInt(ROOM_CHARS.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function normalizeSettings(settings = {}) {
  const parsedWolves = Number.parseInt(settings.wolves, 10);
  const wolves = Math.min(5, Math.max(0, Number.isFinite(parsedWolves) ? parsedWolves : 1));
  const villagers = Math.min(16, Math.max(0, Number.parseInt(settings.villagers, 10) || 0));
  const roles = {};
  for (const role of OPTIONAL_ROLES) {
    roles[role] = BASE_OPTIONAL_ROLES.includes(role)
      ? settings.roles?.[role] !== false
      : settings.roles?.[role] === true;
  }
  return {
    wolves,
    villagers,
    roles,
    lovers: settings.lovers !== false
  };
}

function createRoom(hostSocket, hostName, settings) {
  const code = makeCode();
  const normalizedSettings = normalizeSettings(settings);
  const configuredPlayers = normalizedSettings.wolves + normalizedSettings.villagers
    + OPTIONAL_ROLES.filter(role => normalizedSettings.roles[role]).length
    + (normalizedSettings.lovers ? 2 : 0);
  if (configuredPlayers < 5) throw new Error('Configura almeno 5 posti totali.');
  const selectedWolves = totalConfiguredWolves(normalizedSettings);
  const correctWolves = recommendedWolfCount(configuredPlayers);
  if (selectedWolves !== correctWolves) {
    throw new Error(`La partita è sbilanciata, scegli il numero di lupi corretto: ${correctWolves}.`);
  }
  const room = {
    code,
    hostId: hostSocket.id,
    settings: normalizedSettings,
    started: false,
    phase: 'lobby',
    nightNumber: 0,
    dayNumber: 0,
    winner: null,
    players: [],
    lovers: [],
    nightSubmissions: {},
    votes: {},
    restartVotes: {},
    lastNightSummary: '',
    lastVoteSummary: '',
    lastNotice: null,
    chat: [],
    insights: {},
    judgeRerollRequestedBy: null,
    judgeExcludedCandidates: []
  };
  rooms.set(code, room);
  addPlayer(room, hostSocket, hostName, true);
  return room;
}

function addPlayer(room, socket, name, isHost = false) {
  const clean = String(name || '').trim().slice(0, 20);
  if (!clean) throw new Error('Inserisci un nickname.');
  if (room.players.some(p => p.name.toLowerCase() === clean.toLowerCase())) throw new Error('Nickname già usato.');
  if (room.players.length >= roomCapacity(room)) throw new Error('Stanza piena');

  room.players.push({
    id: socket.id,
    name: clean,
    alive: !room.started,
    role: null,
    lover: false,
    powerUsed: false,
    maskTarget: null,
    cursedPending: false,
    waiting: room.started,
    isHost
  });
  socket.join(room.code);
  socket.data.roomCode = room.code;
}

function living(room) { return room.players.filter(p => p.alive); }
function byId(room, id) { return room.players.find(p => p.id === id); }
function connectedRoomPlayers(room) { return room.players.filter(player => io.sockets.sockets.has(player.id)); }
function isWolfRole(role) { return WOLF_ROLES.includes(role); }
function totalConfiguredWolves(settings) { return settings.wolves + EXTRA_WOLF_ROLES.filter(role => settings.roles[role]).length; }
function factionForRole(role) {
  if (isWolfRole(role)) return 'wolves';
  if (role === 'jester' || role === 'mask') return 'neutral';
  return 'village';
}
function selectedSpecialCount(room) { return OPTIONAL_ROLES.filter(role => room.settings.roles[role]).length; }
function roomCapacity(room) { return room.settings.wolves + room.settings.villagers + selectedSpecialCount(room) + (room.settings.lovers ? 2 : 0); }
function recommendedWolfCount(playerCount) { return Math.max(1, Math.floor(playerCount / 5)); }
function nightActors(room) {
  return room.players.filter(player => player.alive || (
    player.role === 'baron' && !player.powerUsed && !player.waiting && io.sockets.sockets.has(player.id)
  ));
}

function publicState(room, viewerId = null) {
  const aliveCount = living(room).length;
  const actors = room.phase === 'night' ? nightActors(room) : [];
  const viewer = viewerId ? byId(room, viewerId) : null;
  return {
    code: room.code,
    hostId: room.hostId,
    settings: room.settings,
    started: room.started,
    phase: room.phase,
    nightNumber: room.nightNumber,
    dayNumber: room.dayNumber,
    winner: room.winner,
    players: room.players.map(p => ({ id: p.id, name: p.name, alive: p.alive, waiting: Boolean(p.waiting), isHost: p.id === room.hostId })),
    lastNightSummary: room.lastNightSummary,
    lastVoteSummary: room.lastVoteSummary,
    lastNotice: room.lastNotice,
    nightReadyCount: room.phase === 'night' ? actors.filter(player => room.nightSubmissions[player.id]).length : 0,
    nightReadyTotal: room.phase === 'night' ? actors.length : 0,
    capacity: roomCapacity(room),
    voteReadyCount: room.phase === 'day' ? Object.keys(room.votes).filter(id => byId(room, id)?.alive).length : 0,
    voteReadyTotal: room.phase === 'day' ? aliveCount : 0,
    judgeExcludedCandidates: room.phase === 'day' ? room.judgeExcludedCandidates : [],
    judgeRepeatPending: room.phase === 'day' && Boolean(room.judgeRerollRequestedBy),
    restartReadyCount: room.phase === 'ended' ? connectedRoomPlayers(room).filter(player => room.restartVotes[player.id]).length : 0,
    restartReadyTotal: room.phase === 'ended' ? connectedRoomPlayers(room).length : 0,
    chat: viewer ? chatForPlayer(room, viewer) : []
  };
}

function privateStateFor(room, playerId) {
  const me = byId(room, playerId);
  if (!me) return null;
  const mateId = room.lovers.find(id => id !== me.id);
  const mate = byId(room, mateId);
  const allWolves = room.players.filter(p => isWolfRole(p.role));
  const visibleWolves = me.role === 'loneWolf' ? allWolves : allWolves.filter(p => p.role !== 'loneWolf');
  const wolves = visibleWolves.map(p => ({ id: p.id, name: p.name, alive: p.alive, role: p.role }));
  const mySubmission = room.nightSubmissions[playerId] || null;
  const mateSubmission = mateId ? room.nightSubmissions[mateId] : null;

  return {
    me: {
      id: me.id,
      name: me.name,
      alive: me.alive,
      role: me.role,
      lover: me.lover,
      powerUsed: Boolean(me.powerUsed),
      cursedPending: Boolean(me.cursedPending),
      waiting: Boolean(me.waiting)
    },
    loverMate: me.lover && mate ? { id: mate.id, name: mate.name, alive: mate.alive } : null,
    loverMateSleepChoice: me.lover && mateSubmission?.type === 'loverSleep' ? mateSubmission.target : null,
    wolfTeam: isWolfRole(me.role) ? wolves : [],
    maskTarget: me.role === 'mask' && me.maskTarget ? (() => {
      const target = byId(room, me.maskTarget);
      return target ? { id: target.id, name: target.name, alive: target.alive } : null;
    })() : null,
    judgeRepeatRequested: room.judgeRerollRequestedBy === me.id,
    hasSubmittedNight: Boolean(mySubmission),
    submittedNightAction: mySubmission,
    myVote: room.votes[playerId] || null,
    hasRequestedRestart: Boolean(room.restartVotes?.[playerId]),
    lastInsight: room.insights[playerId] || null,
    chat: chatForPlayer(room, me),
    privateChat: privateChatForPlayer(room, me)
  };
}

function chatForPlayer(room, player) {
  return room.chat
    .filter(message => (player.alive || player.waiting)
      ? message.channel === 'alive'
      : message.channel === 'alive' || message.channel === 'dead')
    .slice(-60);
}

function privateChatForPlayer(room, player) {
  let channel = null;
  let label = '';
  let canSend = false;
  let readOnlyReason = '';

  if (room.lovers.includes(player.id)) {
    const mate = byId(room, room.lovers.find(id => id !== player.id));
    channel = 'lovers';
    label = 'Innamorati';
    canSend = Boolean(player.alive && mate?.alive);
    if (!canSend) readOnlyReason = 'La chat degli Innamorati è in sola lettura quando uno dei due non è più vivo.';
  } else if (isWolfRole(player.role)) {
    channel = 'wolves';
    label = 'Branco';
    canSend = Boolean(player.alive && player.role !== 'loneWolf');
    if (player.role === 'loneWolf') readOnlyReason = 'Il Lupo Solitario può leggere il branco, ma non scrivere senza rivelarsi.';
    else if (!player.alive) readOnlyReason = 'Da morto non puoi scrivere nella chat del branco.';
  }

  if (!channel) return null;
  return {
    channel,
    label,
    canSend,
    readOnlyReason,
    messages: room.chat.filter(message => message.channel === channel).slice(-60)
  };
}

function emitRoom(room) {
  for (const p of room.players) {
    io.to(p.id).emit('state', publicState(room, p.id));
    io.to(p.id).emit('privateState', privateStateFor(room, p.id));
  }
}

function buildRoles(room) {
  const n = room.players.length;
  const selectedSpecials = OPTIONAL_ROLES.filter(role => room.settings.roles[role]);
  const capacity = roomCapacity(room);
  if (n < capacity) throw new Error(`Mancano ${capacity - n} giocatori per iniziare.`);
  if (n > capacity) throw new Error('Stanza piena');
  const correctWolves = recommendedWolfCount(capacity);
  const configuredWolves = totalConfiguredWolves(room.settings);
  if (configuredWolves !== correctWolves) {
    throw new Error(`La partita è sbilanciata, scegli il numero di lupi corretto: ${correctWolves}.`);
  }

  const roles = [];
  for (let i = 0; i < room.settings.wolves; i++) roles.push('wolf');
  roles.push(...selectedSpecials);
  for (let i = 0; i < room.settings.villagers; i++) roles.push('villager');
  if (room.settings.lovers) roles.push('lover', 'lover');
  return shuffle(roles);
}

function createRoleAssignment(room, previousRoles = null) {
  let assignment = null;
  for (let attempt = 0; attempt < 24; attempt++) {
    const roles = buildRoles(room);
    assignment = new Map(room.players.map((player, index) => [player.id, roles[index]]));
    if (!previousRoles || room.players.some(player => previousRoles.get(player.id) !== assignment.get(player.id))) break;
  }

  // Garanzia finale: un Restart non può lasciare l'intera assegnazione identica.
  if (previousRoles && room.players.every(player => previousRoles.get(player.id) === assignment.get(player.id))) {
    const first = room.players[0];
    const other = room.players.find(player => assignment.get(player.id) !== assignment.get(first.id));
    if (other) {
      const firstRole = assignment.get(first.id);
      assignment.set(first.id, assignment.get(other.id));
      assignment.set(other.id, firstRole);
    }
  }
  return assignment;
}

function startGame(room, previousRoles = null) {
  if (roomCapacity(room) < 5) throw new Error('Configura almeno 5 posti totali.');

  const assignment = createRoleAssignment(room, previousRoles);
  room.started = true;
  room.phase = 'night';
  room.nightNumber = 1;
  room.dayNumber = 0;
  room.winner = null;
  room.lastNightSummary = '';
  room.lastVoteSummary = '';
  room.lastNotice = null;
  room.nightSubmissions = {};
  room.votes = {};
  room.restartVotes = {};
  room.insights = {};
  room.judgeRerollRequestedBy = null;
  room.judgeExcludedCandidates = [];

  room.players.forEach(p => {
    p.role = assignment.get(p.id);
    p.alive = true;
    p.lover = false;
    p.powerUsed = false;
    p.maskTarget = null;
    p.cursedPending = false;
    p.waiting = false;
  });

  room.lovers = [];
  if (room.settings.lovers) {
    const loverPlayers = room.players.filter(player => player.role === 'lover');
    if (loverPlayers.length !== 2) throw new Error('La partita deve contenere esattamente due Innamorati.');
    room.lovers = loverPlayers.map(player => player.id);
    loverPlayers.forEach(player => { player.lover = true; });
  }
}

function restartGame(room, isConnected = playerId => io.sockets.sockets.has(playerId)) {
  const connectedPlayers = room.players.filter(player => isConnected(player.id));
  if (connectedPlayers.length < 5) throw new Error('Servono almeno 5 giocatori connessi per usare Restart.');
  const previousRoles = new Map(connectedPlayers.map(player => [player.id, player.role]));
  room.players = connectedPlayers;
  const totalWolves = recommendedWolfCount(connectedPlayers.length);
  let enabledWolfExtras = EXTRA_WOLF_ROLES.filter(role => room.settings.roles[role]);
  while (enabledWolfExtras.length > totalWolves) {
    const disabled = enabledWolfExtras.pop();
    room.settings.roles[disabled] = false;
  }
  room.settings.wolves = totalWolves - enabledWolfExtras.length;
  const loverSlots = room.settings.lovers ? 2 : 0;
  let enabledSpecials = [...BASE_OPTIONAL_ROLES, ...EXTRA_VILLAGE_ROLES].filter(role => room.settings.roles[role]);
  while (totalWolves + loverSlots + enabledSpecials.length > connectedPlayers.length && enabledSpecials.length) {
    const disabled = enabledSpecials.pop();
    room.settings.roles[disabled] = false;
  }
  room.settings.villagers = connectedPlayers.length - totalWolves - loverSlots - enabledSpecials.length;
  if (room.settings.villagers < 0) throw new Error('Troppi ruoli per i giocatori rimasti.');
  room.started = false;
  room.phase = 'lobby';
  room.nightNumber = 0;
  room.dayNumber = 0;
  room.winner = null;
  room.lovers = [];
  room.nightSubmissions = {};
  room.votes = {};
  room.restartVotes = {};
  room.lastNightSummary = '';
  room.lastVoteSummary = '';
  room.insights = {};
  room.judgeRerollRequestedBy = null;
  room.judgeExcludedCandidates = [];
  room.chat = [];
  room.players.forEach(player => {
    player.alive = true;
    player.role = null;
    player.lover = false;
    player.powerUsed = false;
    player.maskTarget = null;
    player.cursedPending = false;
  });
  startGame(room, previousRoles);
}

function maybeAutoRestart(room, isConnected = playerId => io.sockets.sockets.has(playerId)) {
  if (room.phase !== 'ended') return false;
  const connected = room.players.filter(player => isConnected(player.id));
  if (connected.length < 5 || !connected.every(player => room.restartVotes[player.id])) return false;
  restartGame(room, isConnected);
  return true;
}

function requestRestart(room, playerId, isConnected = id => io.sockets.sockets.has(id)) {
  if (room.phase !== 'ended') throw new Error('La partita non è ancora terminata.');
  const connected = room.players.filter(player => isConnected(player.id));
  if (connected.length < 5) throw new Error('Servono almeno 5 giocatori connessi per ricominciare.');
  if (!connected.some(player => player.id === playerId)) throw new Error('Giocatore non connesso.');
  room.restartVotes[playerId] = true;
  return maybeAutoRestart(room, isConnected);
}

function removePlayerFromRoom(room, playerId) {
  const leaving = byId(room, playerId);
  if (!leaving) return { leaving: null, affectedVotes: 0, affectedNightActions: 0 };

  let affectedVotes = 0;
  for (const [voterId, targetId] of Object.entries(room.votes)) {
    if (targetId === playerId) {
      delete room.votes[voterId];
      affectedVotes += 1;
    }
  }
  delete room.votes[playerId];

  let affectedNightActions = 0;
  for (const [actorId, action] of Object.entries(room.nightSubmissions)) {
    if (action?.target === playerId || action?.targets?.includes(playerId)) {
      const actor = byId(room, actorId);
      if (actor && (
        (actor.role === 'alphaWolf' && action.unstoppable) ||
        (actor.role === 'loneWolf' && action.override) ||
        actor.role === 'archivist' || actor.role === 'mask'
      )) {
        actor.powerUsed = false;
        if (actor.role === 'mask') actor.maskTarget = null;
        delete room.insights[actor.id];
      }
      delete room.nightSubmissions[actorId];
      affectedNightActions += 1;
    }
  }
  delete room.nightSubmissions[playerId];
  delete room.restartVotes[playerId];

  room.players = room.players.filter(player => player.id !== playerId);
  room.judgeExcludedCandidates = room.judgeExcludedCandidates.filter(id => id !== playerId);
  if (room.judgeRerollRequestedBy === playerId) room.judgeRerollRequestedBy = null;
  room.lovers = room.lovers.filter(id => id !== playerId);
  if (room.lovers.length < 2) {
    room.players.forEach(player => { player.lover = false; });
    room.lovers = [];
  }
  if (room.hostId === playerId && room.players.length) room.hostId = room.players[0].id;
  return { leaving, affectedVotes, affectedNightActions };
}

function checkWin(room, lynchedPlayer = null) {
  if (lynchedPlayer) {
    const winningMask = living(room).find(player => player.role === 'mask' && player.maskTarget === lynchedPlayer.id);
    if (winningMask && lynchedPlayer.role === 'jester') room.winner = 'maskJester';
    else if (winningMask) room.winner = 'mask';
    else if (lynchedPlayer.role === 'jester') room.winner = 'jester';
    if (room.winner) {
      room.phase = 'ended';
      return true;
    }
  }

  const alive = living(room);
  const wolves = alive.filter(p => isWolfRole(p.role));
  const others = alive.filter(p => !isWolfRole(p.role));
  if (wolves.length === 0) {
    room.winner = 'village';
    room.phase = 'ended';
    return true;
  }
  if (wolves.length >= others.length) {
    room.winner = 'wolves';
    room.phase = 'ended';
    return true;
  }
  return false;
}

function applyPendingCursedConversions(room) {
  for (const player of room.players) {
    if (!player.alive || player.role !== 'cursed' || !player.cursedPending) continue;
    player.role = 'wolf';
    player.cursedPending = false;
    player.powerUsed = true;
    room.insights[player.id] = {
      night: room.nightNumber,
      title: 'La maledizione si compie',
      text: 'Sei diventato un Lupo e da questa notte fai parte del branco.'
    };
  }
}

function beginNextNight(room) {
  room.phase = 'night';
  room.nightNumber += 1;
  room.nightSubmissions = {};
  room.judgeRerollRequestedBy = null;
  room.judgeExcludedCandidates = [];
  applyPendingCursedConversions(room);
  checkWin(room);
}

function copyMythomaniacRole(room, mythomaniac, copiedPlayer) {
  if (!mythomaniac || !copiedPlayer?.role) throw new Error('Il ruolo scelto non può essere copiato.');

  const copiedRole = copiedPlayer.role;
  mythomaniac.role = copiedRole;
  mythomaniac.powerUsed = false;
  mythomaniac.cursedPending = false;
  mythomaniac.maskTarget = copiedRole === 'mask' ? copiedPlayer.maskTarget || null : null;
  // Il legame degli Innamorati resta una relazione esclusiva fra i due giocatori originali.
  mythomaniac.lover = false;
  room.insights[mythomaniac.id] = {
    night: room.nightNumber,
    title: 'Nuova identità',
    text: `Hai copiato ${copiedPlayer.name}: ora sei ${ROLE_LABELS[copiedRole] || copiedRole}.`
  };
  return copiedRole;
}

function resolveNight(room) {
  const alivePlayers = living(room);
  const wolfVotes = [];
  let guardTarget = null;
  let unstoppableAttack = false;
  let loneOverrideTarget = null;

  for (const p of alivePlayers) {
    const action = room.nightSubmissions[p.id];
    if (!action) continue;
    if (isWolfRole(p.role) && action.type === 'wolfKill' && byId(room, action.target)?.alive) {
      wolfVotes.push(action.target);
      if (p.role === 'alphaWolf' && action.unstoppable) unstoppableAttack = true;
      if (p.role === 'loneWolf' && action.override) loneOverrideTarget = action.target;
    }
    if (p.role === 'guard' && action.type === 'guard' && byId(room, action.target)?.alive) guardTarget = action.target;
  }

  let wolfTarget = loneOverrideTarget;
  if (!wolfTarget && wolfVotes.length) {
    const counts = {};
    for (const id of wolfVotes) counts[id] = (counts[id] || 0) + 1;
    const max = Math.max(...Object.values(counts));
    const top = Object.keys(counts).filter(id => counts[id] === max);
    wolfTarget = top[randomInt(top.length)];
  }

  let deaths = [];
  let result = 'Nessuno è morto questa notte.';

  if (wolfTarget) {
    const target = byId(room, wolfTarget);
    const aliveLovers = room.lovers.filter(id => byId(room, id)?.alive);
    const isLover = aliveLovers.includes(wolfTarget);

    if (isLover && aliveLovers.length === 2) {
      const [loverA, loverB] = aliveLovers;
      const choiceA = room.nightSubmissions[loverA];
      const choiceB = room.nightSubmissions[loverB];
      const submittedHouses = [choiceA, choiceB]
        .filter(choice => choice?.type === 'loverSleep' && room.lovers.includes(choice.target))
        .map(choice => choice.target);
      const differentChoices = submittedHouses.length === 2 && submittedHouses[0] !== submittedHouses[1];
      const sleepHouse = submittedHouses.length === 2
        ? (differentChoices ? submittedHouses[randomInt(submittedHouses.length)] : submittedHouses[0])
        : null;

      if (differentChoices && sleepHouse) {
        const chosenName = byId(room, sleepHouse)?.name || 'uno degli Innamorati';
        for (const loverId of aliveLovers) {
          room.insights[loverId] = {
            night: room.nightNumber,
            title: 'Casa sorteggiata',
            text: `Avete scelto due case diverse: questa notte il gioco ha scelto casualmente la casa di ${chosenName}.`
          };
        }
      }

      if (sleepHouse === wolfTarget) {
        if (guardTarget === wolfTarget && !unstoppableAttack) {
          result = 'Nessuno è morto questa notte.';
        } else {
          deaths = aliveLovers;
          result = `${byId(room, deaths[0]).name} e ${byId(room, deaths[1]).name} sono morti insieme durante la notte.`;
        }
      } else {
        // Il lupo ha attaccato la casa rimasta vuota.
        result = 'Nessuno è morto questa notte.';
      }
    } else if (guardTarget === wolfTarget && !unstoppableAttack) {
      result = 'Nessuno è morto questa notte.';
    } else if (target.role === 'cursed' && !target.cursedPending) {
      target.cursedPending = true;
      result = 'Nessuno è morto questa notte.';
      room.insights[target.id] = {
        night: room.nightNumber,
        title: 'Il morso della maledizione',
        text: 'I Lupi ti hanno scelto. Sei sopravvissuto, ma diventerai un Lupo dalla prossima notte.'
      };
    } else {
      deaths = [wolfTarget];
      result = `${target.name} è morto durante la notte.`;
    }
  }

  deaths.forEach(id => {
    const p = byId(room, id);
    if (p) p.alive = false;
  });

  for (const player of room.players) {
    const action = room.nightSubmissions[player.id];
    if (!action) continue;

    if (player.role === 'mythomaniac' && action.type === 'mythCopy') {
      const copied = byId(room, action.target);
      copyMythomaniacRole(room, player, copied);
    }

    if (player.role === 'baron' && action.type === 'baronRevive' && !player.powerUsed) {
      const revived = byId(room, action.target);
      if (revived && !revived.alive) {
        revived.alive = true;
        player.powerUsed = true;
        result += ` ${revived.name} è tornato in vita grazie a Baron Samedi.`;
      }
    }
  }

  room.lastNightSummary = result;
  room.lastVoteSummary = '';
  room.nightSubmissions = {};
  room.dayNumber += 1;
  room.phase = 'day';
  checkWin(room);
}

function maybeAutoResolveNight(room) {
  if (room.phase !== 'night') return false;
  const actors = nightActors(room);
  if (!actors.length) return false;
  const allSubmitted = actors.every(p => Boolean(room.nightSubmissions[p.id]));
  if (!allSubmitted) return false;
  resolveNight(room);
  return true;
}

function resolveVote(room) {
  const aliveIds = new Set(living(room).map(p => p.id));
  const counts = {};
  for (const [voter, target] of Object.entries(room.votes)) {
    if (!aliveIds.has(voter) || !aliveIds.has(target)) continue;
    counts[target] = (counts[target] || 0) + 1;
  }

  if (!Object.keys(counts).length) {
    room.lastVoteSummary = 'Nessun giocatore è stato eliminato.';
    room.votes = {};
    beginNextNight(room);
    return;
  }

  const max = Math.max(...Object.values(counts));
  const top = Object.keys(counts).filter(id => counts[id] === max);
  if (top.length > 1) {
    room.lastVoteSummary = 'La votazione è finita in parità: nessuno è stato eliminato.';
    room.votes = {};
    beginNextNight(room);
    return;
  }

  const eliminated = byId(room, top[0]);
  const judge = byId(room, room.judgeRerollRequestedBy);
  if (judge?.alive && judge.role === 'judge' && !judge.powerUsed && eliminated.id !== judge.id) {
    judge.powerUsed = true;
    room.judgeRerollRequestedBy = null;
    room.judgeExcludedCandidates = [eliminated.id];
    room.votes = {};
    room.lastVoteSummary = `Il Giudice ha annullato la votazione: ${eliminated.name} non può essere candidato nel nuovo voto.`;
    return;
  }

  room.judgeRerollRequestedBy = null;
  eliminated.alive = false;
  room.lastVoteSummary = `${eliminated.name} è stato eliminato dal villaggio.`;
  room.votes = {};
  if (!checkWin(room, eliminated)) {
    beginNextNight(room);
  }
}

function maybeAutoResolveVote(room) {
  if (room.phase !== 'day') return false;
  const alive = living(room);
  if (!alive.length || !alive.every(p => Object.prototype.hasOwnProperty.call(room.votes, p.id))) return false;
  resolveVote(room);
  return true;
}

function expectedNightAction(room, player) {
  // I Lupi hanno sempre e soltanto l'azione di attacco, anche in presenza di dati corrotti.
  if (isWolfRole(player.role)) return 'wolfKill';
  const mateId = room.lovers.find(id => id !== player.id);
  const mate = byId(room, mateId);
  if (player.lover && player.alive && mate?.alive) return 'loverSleep';

  if (player.role === 'seer') return 'seer';
  if (player.role === 'guard') return 'guard';
  if (player.role === 'mythomaniac' && !player.powerUsed) return 'mythCopy';
  if (player.role === 'archivist' && !player.powerUsed) return 'archivistCompare';
  if (player.role === 'mask' && !player.powerUsed && room.nightNumber === 1) return 'maskChoose';
  if (player.role === 'baron' && !player.powerUsed && room.players.some(p => !p.alive)) return 'baron';
  if (player.role === 'medium') {
    const hasDead = room.players.some(p => !p.alive);
    return hasDead ? 'medium' : 'sleep';
  }
  return 'sleep';
}

function validateNightSubmission(room, player, action) {
  const ghostBaron = player?.role === 'baron' && !player.alive && !player.powerUsed;
  if (!player?.alive && !ghostBaron) throw new Error('Sei eliminato.');
  if (room.phase !== 'night') throw new Error('Non è notte.');
  if (room.nightSubmissions[player.id]) throw new Error('Hai già inviato la tua azione per questa notte.');
  if (!action || typeof action.type !== 'string') throw new Error('Azione non valida.');

  const expected = expectedNightAction(room, player);
  const validBaronAction = expected === 'baron' && (action.type === 'baronRevive' || action.type === 'baronPass');
  if (action.type !== expected && !validBaronAction) throw new Error('Questa non è l’azione disponibile per te questa notte.');

  if (action.type === 'sleep' || action.type === 'baronPass') return;

  if (action.type === 'archivistCompare') {
    if (!Array.isArray(action.targets) || action.targets.length !== 2 || action.targets[0] === action.targets[1]) {
      throw new Error('L’Archivista deve scegliere due giocatori diversi.');
    }
    if (action.targets.some(id => !byId(room, id)?.alive)) throw new Error('Puoi confrontare solo giocatori vivi.');
    return;
  }

  const target = byId(room, action.target);

  if (action.type === 'baronRevive') {
    if (!target || target.alive) throw new Error('Baron Samedi può riportare in vita soltanto un morto.');
    return;
  }

  if (action.type === 'loverSleep') {
    if (!room.lovers.includes(action.target)) throw new Error('Puoi dormire solo in una delle vostre due case.');
    return;
  }

  if (action.type === 'medium') {
    if (!target || target.alive) throw new Error('Il Medium può consultare solo i morti.');
    return;
  }

  if (!target?.alive) throw new Error('Bersaglio non valido.');
  if (action.type === 'wolfKill') {
    const secretlyTargetableLoneWolf = target.role === 'loneWolf' && player.role !== 'loneWolf';
    if (isWolfRole(target.role) && !secretlyTargetableLoneWolf) throw new Error('Non puoi attaccare un altro Lupo.');
    if (action.unstoppable && (player.role !== 'alphaWolf' || player.powerUsed)) throw new Error('Il potere del Lupo Alfa non è disponibile.');
    if (action.override && (player.role !== 'loneWolf' || player.powerUsed)) throw new Error('Il potere del Lupo Solitario non è disponibile.');
    return;
  }
  if ((action.type === 'seer' || action.type === 'mythCopy' || action.type === 'maskChoose') && target.id === player.id) {
    throw new Error('Non puoi scegliere te stesso.');
  }
}

io.on('connection', socket => {
  socket.on('createRoom', ({ name, settings }, cb = () => {}) => {
    try {
      const room = createRoom(socket, name, settings);
      emitRoom(room);
      cb({ ok: true, code: room.code });
    } catch (e) { cb({ ok: false, error: e.message }); }
  });

  socket.on('joinRoom', ({ code, name }, cb = () => {}) => {
    try {
      const room = rooms.get(String(code || '').toUpperCase());
      if (!room) throw new Error('Stanza non trovata.');
      addPlayer(room, socket, name);
      emitRoom(room);
      cb({ ok: true, code: room.code });
    } catch (e) { cb({ ok: false, error: e.message }); }
  });

  socket.on('startGame', (_, cb = () => {}) => {
    try {
      const room = rooms.get(socket.data.roomCode);
      if (!room || room.hostId !== socket.id) throw new Error('Solo l’host può iniziare.');
      startGame(room);
      emitRoom(room);
      cb({ ok: true });
    } catch (e) { cb({ ok: false, error: e.message }); }
  });

  socket.on('restartGame', (_, cb = () => {}) => {
    try {
      const room = rooms.get(socket.data.roomCode);
      const player = room ? byId(room, socket.id) : null;
      if (!room || !player) throw new Error('Stanza non trovata.');
      const restarted = requestRestart(room, player.id);
      emitRoom(room);
      cb({ ok: true, restarted });
    } catch (e) { cb({ ok: false, error: e.message }); }
  });

  socket.on('submitNightAction', (action, cb = () => {}) => {
    try {
      const room = rooms.get(socket.data.roomCode);
      if (!room) throw new Error('Stanza non trovata.');
      const player = byId(room, socket.id);
      validateNightSubmission(room, player, action);

      const storedAction = {
        type: action.type,
        target: action.target || null,
        targets: Array.isArray(action.targets) ? [...action.targets] : null,
        unstoppable: Boolean(action.unstoppable),
        override: Boolean(action.override)
      };
      room.nightSubmissions[player.id] = storedAction;

      if (player.role === 'alphaWolf' && storedAction.unstoppable) player.powerUsed = true;
      if (player.role === 'loneWolf' && storedAction.override) player.powerUsed = true;
      if (player.role === 'mask' && action.type === 'maskChoose') {
        player.maskTarget = action.target;
        player.powerUsed = true;
        const target = byId(room, action.target);
        room.insights[player.id] = { night: room.nightNumber, title: 'Obiettivo scelto', text: `Vincerai se ${target.name} verrà eliminato dal voto mentre sei ancora vivo.` };
      }

      if (action.type === 'seer') {
        const target = byId(room, action.target);
        room.insights[player.id] = {
          night: room.nightNumber,
          title: 'Visione del Veggente',
          text: `${target.name} ${isWolfRole(target.role) ? 'È un Lupo.' : 'NON è un Lupo.'}`
        };
      }

      if (action.type === 'archivistCompare') {
        const [first, second] = action.targets.map(id => byId(room, id));
        const sameFaction = factionForRole(first.role) === factionForRole(second.role);
        player.powerUsed = true;
        room.insights[player.id] = {
          night: room.nightNumber,
          title: 'Verdetto dell’Archivista',
          text: `${first.name} e ${second.name} appartengono a fazioni ${sameFaction ? 'UGUALI' : 'DIFFERENTI'}.`
        };
      }

      if (action.type === 'medium') {
        const target = byId(room, action.target);
        room.insights[player.id] = {
          night: room.nightNumber,
          title: 'Voce dall’aldilà',
          text: `${target.name} era ${ROLE_LABELS[target.role] || target.role}.`
        };
      }

      const resolved = maybeAutoResolveNight(room);
      emitRoom(room);
      cb({ ok: true, resolved });
    } catch (e) { cb({ ok: false, error: e.message }); }
  });

  socket.on('vote', ({ target }, cb = () => {}) => {
    try {
      const room = rooms.get(socket.data.roomCode);
      const player = room ? byId(room, socket.id) : null;
      if (!room || room.phase !== 'day') throw new Error('Non è il momento della votazione.');
      if (!player?.alive) throw new Error('Sei eliminato.');
      if (Object.prototype.hasOwnProperty.call(room.votes, player.id)) throw new Error('Hai già inviato il tuo voto.');
      if (target !== '__none__' && !byId(room, target)?.alive) throw new Error('Bersaglio non valido.');
      if (target !== '__none__' && room.judgeExcludedCandidates.includes(target)) throw new Error('Questo giocatore non può essere candidato nella nuova votazione.');
      room.votes[player.id] = target;
      const resolved = maybeAutoResolveVote(room);
      emitRoom(room);
      cb({ ok: true, resolved });
    } catch (e) { cb({ ok: false, error: e.message }); }
  });

  socket.on('useJudgePower', (_, cb = () => {}) => {
    try {
      const room = rooms.get(socket.data.roomCode);
      const player = room ? byId(room, socket.id) : null;
      if (!room || room.phase !== 'day') throw new Error('Il potere del Giudice si usa durante la votazione.');
      if (!player?.alive || player.role !== 'judge') throw new Error('Non puoi usare il potere del Giudice.');
      if (player.powerUsed) throw new Error('Hai già usato il potere del Giudice.');
      if (room.judgeRerollRequestedBy) throw new Error('La ripetizione del voto è già stata richiesta.');
      room.judgeRerollRequestedBy = player.id;
      emitRoom(room);
      cb({ ok: true });
    } catch (e) { cb({ ok: false, error: e.message }); }
  });

  socket.on('sendChat', ({ text, channel: requestedChannel }, cb = () => {}) => {
    try {
      const room = rooms.get(socket.data.roomCode);
      const player = room ? byId(room, socket.id) : null;
      if (!room || !player) throw new Error('Stanza non trovata.');
      const clean = String(text || '').trim().slice(0, 300);
      if (!clean) throw new Error('Scrivi un messaggio.');
      let channel = (player.alive || player.waiting) ? 'alive' : 'dead';
      if (requestedChannel === 'lovers' || requestedChannel === 'wolves') {
        const privateChat = privateChatForPlayer(room, player);
        if (!privateChat || privateChat.channel !== requestedChannel) throw new Error('Questa chat privata non è disponibile per te.');
        if (!privateChat.canSend) throw new Error(privateChat.readOnlyReason || 'Non puoi scrivere in questa chat privata.');
        channel = requestedChannel;
      }
      const message = { id: `${Date.now()}-${socket.id}`, playerId: player.id, name: player.name, text: clean, channel };
      room.chat.push(message);
      if (room.chat.length > 180) room.chat.splice(0, room.chat.length - 180);
      // Metodo V4: la chat viaggia nello stato principale personalizzato del giocatore.
      emitRoom(room);
      const messages = channel === 'lovers' || channel === 'wolves'
        ? privateChatForPlayer(room, player)?.messages || []
        : chatForPlayer(room, player);
      cb({ ok: true, message, messages });
    } catch (e) { cb({ ok: false, error: e.message }); }
  });

  socket.on('leaveRoom', (_, cb = () => {}) => {
    try {
      const room = rooms.get(socket.data.roomCode);
      if (!room) return cb({ ok: true });
      room.players = room.players.filter(player => player.id !== socket.id);
      socket.leave(room.code);
      socket.data.roomCode = null;
      if (!room.players.length) rooms.delete(room.code);
      else {
        if (room.hostId === socket.id) room.hostId = room.players[0].id;
        emitRoom(room);
      }
      cb({ ok: true });
    } catch (e) { cb({ ok: false, error: e.message }); }
  });

  socket.on('exitRoom', (_, cb = () => {}) => {
    try {
      const room = rooms.get(socket.data.roomCode);
      if (!room) return cb({ ok: true });
      const { leaving, affectedVotes, affectedNightActions } = removePlayerFromRoom(room, socket.id);
      socket.leave(room.code);
      socket.data.roomCode = null;
      if (!leaving) return cb({ ok: true });
      if (!room.players.length) {
        rooms.delete(room.code);
        return cb({ ok: true });
      }

      let extra = '';
      if (affectedVotes) extra = ` ${affectedVotes === 1 ? 'Un voto è stato annullato: il giocatore coinvolto può votare di nuovo.' : `${affectedVotes} voti sono stati annullati: i giocatori coinvolti possono votare di nuovo.`}`;
      if (affectedNightActions) extra += ` ${affectedNightActions === 1 ? 'Un’azione notturna deve essere scelta di nuovo.' : `${affectedNightActions} azioni notturne devono essere scelte di nuovo.`}`;
      room.lastNotice = { id: `${Date.now()}-${socket.id}`, text: `${leaving.name} è uscito dalla partita.${extra}` };

      if (room.started && room.phase !== 'ended') {
        if (!leaving.alive || !checkWin(room)) {
          if (room.phase === 'night') maybeAutoResolveNight(room);
          if (room.phase === 'day') maybeAutoResolveVote(room);
        }
      } else if (room.phase === 'ended') {
        maybeAutoRestart(room);
      }
      emitRoom(room);
      cb({ ok: true });
    } catch (e) { cb({ ok: false, error: e.message }); }
  });

  socket.on('disconnect', () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room) return;

    const disconnecting = byId(room, socket.id);
    if (!room.started || room.phase === 'ended' || disconnecting?.waiting) {
      room.players = room.players.filter(p => p.id !== socket.id);
      delete room.restartVotes[socket.id];
      if (!room.players.length) {
        rooms.delete(code);
        return;
      }
      if (room.hostId === socket.id) room.hostId = room.players[0].id;
      if (room.phase === 'ended') maybeAutoRestart(room);
    } else {
      const p = disconnecting;
      if (p) p.alive = false;
      if (!checkWin(room)) {
        if (room.phase === 'night') maybeAutoResolveNight(room);
        if (room.phase === 'day') maybeAutoResolveVote(room);
      }
    }
    emitRoom(room);
  });
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  server.listen(PORT, () => console.log(`Lupus Online su http://localhost:${PORT}`));
}

module.exports = {
  server, io,
  normalizeSettings, roomCapacity, recommendedWolfCount, totalConfiguredWolves, isWolfRole, factionForRole,
  buildRoles, expectedNightAction, validateNightSubmission, resolveNight, resolveVote, maybeAutoResolveVote,
  publicState, privateStateFor, chatForPlayer, privateChatForPlayer, restartGame, requestRestart, checkWin, beginNextNight,
  copyMythomaniacRole
};
