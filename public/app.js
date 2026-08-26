const socket = io();
let state = null;
let privateState = null;
let pendingNightTarget = null;
let pendingNightTargets = [];
let pendingNightType = null;
let pendingNightPower = false;
let previousPhase = null;
let seenNoticeId = null;
let activeChatMode = 'general';
let lastRenderedChatMode = 'general';

const $ = s => document.querySelector(s);
const homeView = $('#homeView');
const gameView = $('#gameView');
const roleCard = $('#roleCard');
const statusCard = $('#statusCard');
const actionCard = $('#actionCard');
const playersList = $('#playersList');
const chatMessages = $('#chatMessages');
const chatPanel = document.querySelector('.chat-panel');
const playersPanel = document.querySelector('.alive-panel');
const roomBadge = $('#roomBadge');
const exitBtn = $('#exitBtn');

const ROLE_INFO = {
  wolf: {
    name: 'Lupo Mannaro',
    image: '/assets/role-wolf.png',
    desc: 'Ogni notte scegli una casa da attaccare. Se ci sono più Lupi, prevale il bersaglio con più voti.',
    strategy: 'Coordina il voto notturno con il branco e durante il giorno evita di difendere troppo apertamente gli altri Lupi.'
  },
  alphaWolf: {
    name: 'Lupo Alfa',
    image: '/assets/role-alpha-wolf.png',
    desc: 'Sei un Lupo extra. Una volta per partita puoi rendere lo sbranamento inarrestabile: la Guardia non può fermarlo.',
    strategy: 'Conserva lo sbranamento inarrestabile per una notte decisiva, soprattutto quando sospetti che la Guardia abbia individuato il bersaglio.'
  },
  loneWolf: {
    name: 'Lupo Solitario',
    image: '/assets/role-lone-wolf.png',
    desc: 'Conosci il branco, ma gli altri Lupi non conoscono te. Una volta puoi sostituire segretamente la vittima scelta.',
    strategy: 'Ascolta il branco senza rivelarti. Usa il cambio di vittima solo quando può migliorare davvero il piano senza attirare sospetti.'
  },
  villager: {
    name: 'Contadino',
    image: '/assets/role-villager.png',
    desc: 'Non hai un potere speciale. Di notte dormi; di giorno osserva, discuti e vota.',
    strategy: 'Confronta voti e contraddizioni. Fai domande brevi e ricorda chi cambia versione quando cresce la pressione.'
  },
  lover: {
    name: 'Innamorato',
    image: '/assets/role-lovers.png',
    desc: 'Siete due giocatori distinti e conoscete l’identità reciproca. Ogni notte scegliete in quale delle vostre due case dormire.',
    strategy: 'Proteggi il tuo compagno senza rendere evidente il vostro legame. Osserva le sue scelte e coordinatevi nella chat privata senza attirare sospetti.'
  },
  seer: {
    name: 'Veggente',
    image: '/assets/role-seer.png',
    desc: 'Ogni notte puoi scegliere un giocatore e scoprire se è un Lupo.',
    strategy: 'Accumula informazioni prima di esporti. Guida il villaggio con domande mirate e rivela il tuo ruolo soltanto quando il vantaggio supera il rischio.'
  },
  guard: {
    name: 'Guardia',
    image: '/assets/role-guard.png',
    desc: 'Ogni notte proteggi la casa di un giocatore. Se i Lupi attaccano quella casa, l’attacco fallisce.',
    strategy: 'Cambia protezione in modo imprevedibile. Osserva chi sembra importante ai Lupi e anticipa il loro bersaglio senza dichiararlo.'
  },
  medium: {
    name: 'Medium',
    image: '/assets/role-medium.png',
    desc: 'Ogni notte puoi interrogare un morto e scoprire quale ruolo aveva.',
    strategy: 'Usa i ruoli dei morti per ricostruire ciò che è successo. Condividi solo i dettagli necessari, così i Lupi non capiscono subito chi sei.'
  },
  jester: {
    name: 'Giullare',
    image: '/assets/role-jester.png',
    desc: 'Vinci immediatamente se il villaggio ti elimina durante la votazione diurna.',
    strategy: 'Crea dubbi senza diventare troppo evidente. Devi sembrare abbastanza sospetto da essere votato, ma non così artificiale da essere ignorato.'
  },
  mythomaniac: {
    name: 'Mitomane',
    image: '/assets/role-mythomaniac.png',
    desc: 'Scegli alla cieca un altro giocatore e copi esattamente il suo ruolo, senza conoscerlo prima.',
    strategy: 'Osserva comportamenti e dichiarazioni prima di scegliere: vedrai soltanto i nomi e scoprirai la nuova identità dopo la trasformazione.'
  },
  baron: {
    name: 'Baron Samedi',
    image: '/assets/role-baron.png',
    desc: 'Una volta per partita puoi riportare in vita un morto. Puoi usare il potere anche dopo essere diventato Fantasma.',
    strategy: 'Non sprecare la resurrezione sul primo morto. Riporta in vita chi può cambiare gli equilibri o possiede informazioni decisive.'
  },
  archivist: {
    name: 'Archivista',
    image: '/assets/role-archivist.png',
    desc: 'Una volta scegli due giocatori e scopri soltanto se appartengono alla stessa fazione o a fazioni differenti.',
    strategy: 'Confronta giocatori che sostengono versioni opposte. Il risultato sulle fazioni vale di più quando una delle due persone è già sospetta.'
  },
  judge: {
    name: 'Giudice',
    image: '/assets/role-judge.png',
    desc: 'Una volta per partita puoi annullare il verdetto e far ripetere il voto con candidati differenti. Non puoi salvare te stesso.',
    strategy: 'Conserva il secondo voto per un verdetto davvero pericoloso. Prima di usarlo, prepara candidati alternativi credibili.'
  },
  mask: {
    name: 'Maschera',
    image: '/assets/role-mask.png',
    desc: 'La prima notte scegli un giocatore. Vinci se viene eliminato dal voto mentre sei ancora vivo.',
    strategy: 'Spingi il villaggio a sospettare del tuo obiettivo senza collegarti troppo a lui. Devi restare vivo fino alla sua esecuzione.'
  },
  cursed: {
    name: 'Maledetto',
    image: '/assets/role-cursed.png',
    desc: 'Inizi umano. Il primo attacco dei Lupi non ti uccide: dalla notte seguente diventi un Lupo.',
    strategy: 'Comportati da umano finché non vieni morso. Dopo la conversione, cambia strategia gradualmente per non rendere evidente il passaggio al branco.'
  }
};
const WOLF_ROLE_KEYS = ['wolf', 'alphaWolf', 'loneWolf'];
const isWolfRole = role => WOLF_ROLE_KEYS.includes(role);

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[ch]));
}

function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

function rpc(event, payload = {}) {
  return new Promise(resolve => socket.emit(event, payload, resolve));
}

async function sendChat() {
  const input = $('#chatInput');
  const text = input.value.trim();
  if (!text) return;
  const privateChannel = activeChatMode === 'private' ? privateState?.privateChat?.channel : null;
  const res = await rpc('sendChat', { text, channel: privateChannel || 'general' });
  if (!res.ok) toast(res.error);
  else {
    input.value = '';
  }
}

$('#sendChatBtn').onclick = sendChat;
$('#chatInput').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendChat();
  }
});
$('#generalChatTab').onclick = () => { activeChatMode = 'general'; renderChat(); };
$('#privateChatTab').onclick = () => { activeChatMode = 'private'; renderChat(); };
$('#openChatBtn').onclick = () => {
  playersPanel.classList.remove('open');
  chatPanel.classList.add('open');
  gameView.classList.add('mobile-balloon-open');
};
$('#closeChatBtn').onclick = () => {
  chatPanel.classList.remove('open');
  gameView.classList.remove('mobile-balloon-open');
};
$('#openPlayersBtn').onclick = () => {
  chatPanel.classList.remove('open');
  playersPanel.classList.add('open');
  gameView.classList.add('mobile-balloon-open');
};
$('#closePlayersBtn').onclick = () => {
  playersPanel.classList.remove('open');
  gameView.classList.remove('mobile-balloon-open');
};
exitBtn.onclick = () => {
  if (!window.confirm('Vuoi davvero uscire dalla partita?')) return;
  exitBtn.disabled = true;
  let navigating = false;
  const goHome = () => {
    if (navigating) return;
    navigating = true;
    window.location.replace('/');
  };
  const fallback = setTimeout(goHome, 700);
  socket.emit('exitRoom', {}, response => {
    if (response?.ok) goHome();
    else {
      clearTimeout(fallback);
      exitBtn.disabled = false;
      toast(response?.error || 'Impossibile uscire dalla partita.');
    }
  });
};

function roomSettingsFromForm() {
  return {
    wolves: Number($('#wolfCount').value),
    villagers: Number($('#villagerCount').value),
    roles: {
      seer: $('#useSeer').checked,
      guard: $('#useGuard').checked,
      medium: $('#useMedium').checked,
      jester: $('#useJester').checked,
      mythomaniac: $('#useMythomaniac').checked,
      baron: $('#useBaron').checked,
      archivist: $('#useArchivist').checked,
      judge: $('#useJudge').checked,
      mask: $('#useMask').checked,
      cursed: $('#useCursed').checked,
      alphaWolf: $('#useAlphaWolf').checked,
      loneWolf: $('#useLoneWolf').checked
    },
    lovers: $('#useLovers').checked
  };
}

function configuredPlayerCount(settings = roomSettingsFromForm()) {
  return settings.wolves + settings.villagers + Object.values(settings.roles).filter(Boolean).length + (settings.lovers ? 2 : 0);
}

function correctWolfCount(players) {
  return Math.max(1, Math.floor(players / 5));
}

function configuredWolfCount(settings = roomSettingsFromForm()) {
  return settings.wolves + Number(settings.roles.alphaWolf) + Number(settings.roles.loneWolf);
}

function showMessage(title, text) {
  $('#messageTitle').textContent = title;
  $('#messageText').textContent = text;
  $('#messageModal').classList.remove('hidden');
}

$('#closeMessage').onclick = () => $('#messageModal').classList.add('hidden');

const instructionRoles = [
  ['wolf', 'Lupi', 'Scelgono una casa da attaccare ogni notte. Non possono mai essere Innamorati.'],
  ['alpha-wolf', 'Lupo Alfa', 'È un Lupo extra. Una volta rende lo sbranamento inarrestabile e annulla ogni protezione.'],
  ['lone-wolf', 'Lupo Solitario', 'Conosce il branco senza essere conosciuto e una volta può cambiare segretamente la vittima.'],
  ['villager', 'Contadini', 'Dormono di notte e usano osservazione, discussione e voto per trovare i Lupi.'],
  ['seer', 'Veggente', 'Ogni notte scopre in segreto se un giocatore è un Lupo.'],
  ['guard', 'Guardia', 'Ogni notte protegge una casa e può impedire l’attacco dei Lupi.'],
  ['medium', 'Medium', 'Interroga un giocatore morto e ne scopre il ruolo.'],
  ['jester', 'Giullare', 'Vince immediatamente se viene eliminato con la votazione del villaggio.'],
  ['mythomaniac', 'Mitomane', 'Durante la notte sceglie alla cieca un altro giocatore: vede soltanto il nome e non conosce la sua carta. Alla risoluzione copia esattamente quel ruolo, con la relativa fazione, i poteri e la condizione di vittoria. Se copia un Innamorato ottiene la carta, ma non spezza né sostituisce la coppia originale.'],
  ['baron', 'Baron Samedi', 'Una volta riporta in vita un morto e può agire anche da Fantasma.'],
  ['archivist', 'Archivista', 'Una volta confronta due giocatori e scopre soltanto se le loro fazioni coincidono.'],
  ['judge', 'Giudice', 'Una volta annulla un verdetto e fa ripetere il voto, ma non può salvare sé stesso.'],
  ['mask', 'Maschera', 'Sceglie un obiettivo la prima notte e vince se viene eliminato dal voto mentre lei è viva.'],
  ['cursed', 'Maledetto', 'Sopravvive al primo attacco e dalla notte seguente diventa un Lupo.'],
  ['lovers', 'Innamorati', 'Ogni notte entrambi scelgono se dormire nella propria casa o in quella del compagno: se indicano la stessa casa dormono lì; se indicano due case diverse, il gioco ne sorteggia una. Se i Lupi attaccano la casa vuota, nessuno dei due muore; se attaccano quella in cui dormono, muoiono insieme salvo una protezione valida.']
];

$('#roleInfoBtn').onclick = () => {
  $('#roleInfoCards').innerHTML = instructionRoles.map(([key, name, desc]) => `
    <article class="instruction-card"><img loading="lazy" src="/assets/role-${key}.png" alt=""><div><h3>${name}</h3><p>${desc}</p></div></article>`).join('');
  $('#roleInfoModal').classList.remove('hidden');
};
$('#closeRoleInfo').onclick = () => $('#roleInfoModal').classList.add('hidden');
$('#roleInfoModal').onclick = e => { if (e.target.id === 'roleInfoModal') $('#roleInfoModal').classList.add('hidden'); };

const roleCarousel = $('#roleCarousel');
const roleCarouselViewport = roleCarousel.querySelector('.role-carousel-viewport');
const roleCarouselTrack = $('#roleCarouselTrack');
const roleCarouselSlides = [...roleCarouselTrack.querySelectorAll('.role-picker-card')];
const roleCarouselDots = $('#roleCarouselDots');
let roleCarouselIndex = 0;
let roleCarouselTouchStart = null;

roleCarouselDots.innerHTML = roleCarouselSlides.map((slide, index) => `
  <button class="carousel-dot" type="button" data-carousel-index="${index}" aria-label="Mostra ${escapeHtml(slide.dataset.roleName)}"></button>
`).join('');

function showRoleCarouselCard(index, focusCard = false) {
  roleCarouselIndex = (index + roleCarouselSlides.length) % roleCarouselSlides.length;
  roleCarouselTrack.style.transform = `translateX(-${roleCarouselIndex * 100}%)`;
  roleCarouselSlides.forEach((slide, slideIndex) => {
    const active = slideIndex === roleCarouselIndex;
    slide.toggleAttribute('inert', !active);
    slide.setAttribute('aria-hidden', String(!active));
  });
  [...roleCarouselDots.children].forEach((dot, dotIndex) => {
    const active = dotIndex === roleCarouselIndex;
    dot.classList.toggle('active', active);
    dot.setAttribute('aria-current', active ? 'true' : 'false');
  });
  const activeSlide = roleCarouselSlides[roleCarouselIndex];
  $('#roleCarouselPosition').textContent = `${roleCarouselIndex + 1} / ${roleCarouselSlides.length} · ${activeSlide.dataset.roleName}`;
  if (focusCard) roleCarouselViewport.focus();
}

function syncRoleToggleLabel(input) {
  const label = input.closest('.role-enable-control')?.querySelector('b');
  if (!label) return;
  if (input.id === 'useLovers') label.textContent = input.checked ? '2 ruoli attivi' : '2 ruoli disattivati';
  else label.textContent = input.checked ? 'Ruolo attivo' : 'Ruolo disattivato';
}

$('#roleCarouselPrev').onclick = () => showRoleCarouselCard(roleCarouselIndex - 1, true);
$('#roleCarouselNext').onclick = () => showRoleCarouselCard(roleCarouselIndex + 1, true);
roleCarouselDots.onclick = event => {
  const dot = event.target.closest('[data-carousel-index]');
  if (dot) showRoleCarouselCard(Number(dot.dataset.carouselIndex), true);
};
roleCarouselViewport.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  showRoleCarouselCard(roleCarouselIndex + (event.key === 'ArrowRight' ? 1 : -1));
});
roleCarouselViewport.addEventListener('touchstart', event => {
  roleCarouselTouchStart = event.changedTouches[0]?.clientX ?? null;
}, { passive: true });
roleCarouselViewport.addEventListener('touchend', event => {
  if (roleCarouselTouchStart === null) return;
  const distance = (event.changedTouches[0]?.clientX ?? roleCarouselTouchStart) - roleCarouselTouchStart;
  roleCarouselTouchStart = null;
  if (Math.abs(distance) > 42) showRoleCarouselCard(roleCarouselIndex + (distance < 0 ? 1 : -1));
}, { passive: true });
roleCarousel.querySelectorAll('.role-enable-control input').forEach(input => {
  syncRoleToggleLabel(input);
  input.addEventListener('change', () => syncRoleToggleLabel(input));
});
showRoleCarouselCard(0);

$('#createBtn').onclick = async () => {
  $('#homeError').textContent = '';
  const settings = roomSettingsFromForm();
  const total = configuredPlayerCount(settings);
  const correct = correctWolfCount(total);
  const selectedWolves = configuredWolfCount(settings);
  if (selectedWolves !== correct) {
    showMessage('Partita sbilanciata', `La partita è sbilanciata: per ${total} giocatori ${correct === 1 ? 'serve 1 ruolo-Lupo' : `servono ${correct} ruoli-Lupo`} in totale. Hai scelto ${selectedWolves} tra Lupi normali, Lupo Alfa e Lupo Solitario.`);
    return;
  }
  const res = await rpc('createRoom', {
    name: $('#nickname').value,
    settings
  });
  if (!res.ok) showMessage('Impossibile creare la stanza', res.error);
};

$('#joinBtn').onclick = async () => {
  $('#homeError').textContent = '';
  const res = await rpc('joinRoom', {
    code: $('#roomCode').value,
    name: $('#nickname').value
  });
  if (!res.ok) {
    if (res.error === 'Stanza piena') showMessage('Stanza piena', 'Stanza piena');
    else $('#homeError').textContent = res.error;
  }
};

socket.on('state', s => {
  document.body.classList.add('game-active');
  const showResolution = previousPhase === 'night' && s.phase === 'day';
  const showVoteResult = previousPhase === 'day' && (s.phase === 'night' || s.phase === 'ended');
  if (previousPhase !== s.phase) {
    pendingNightTarget = null;
    pendingNightTargets = [];
    pendingNightType = null;
    pendingNightPower = false;
    previousPhase = s.phase;
  }
  state = s;
  if (s.lastNotice?.id && s.lastNotice.id !== seenNoticeId) {
    seenNoticeId = s.lastNotice.id;
    showGameNotice(s.lastNotice.text);
  }
  homeView.classList.add('hidden');
  gameView.classList.remove('hidden');
  roomBadge.classList.remove('hidden');
  exitBtn.classList.remove('hidden');
  roomBadge.textContent = s.code;
  render();
  if (showResolution) showResolutionOverlay(s.lastNightSummary);
  if (showVoteResult) showVoteResultOverlay(s.lastVoteSummary);
});

socket.on('privateState', s => {
  privateState = s;
  if (s?.hasSubmittedNight) {
    pendingNightTarget = null;
    pendingNightTargets = [];
    pendingNightType = null;
    pendingNightPower = false;
  }
  render();
});

function render() {
  if (!state || !privateState) return;
  renderStatus();
  renderRole();
  renderAction();
  renderPlayers();
  renderChat();
}

function showGameNotice(text) {
  const notice = $('#gameNotice');
  notice.textContent = text;
  notice.classList.remove('hidden');
  clearTimeout(notice._timer);
  notice._timer = setTimeout(() => notice.classList.add('hidden'), 6500);
}

function showVoteResultOverlay(summary) {
  const noElimination = /nessuno/i.test(summary || '');
  const overlay = $('#resolutionOverlay');
  overlay.innerHTML = `<div class="resolution-scene ${noElimination ? 'safe' : 'death'}">
    <div class="vote-result-icon">${noElimination ? '—' : '✦'}</div><div class="resolution-kicker">VOTAZIONE CONCLUSA</div>
    <h2>${escapeHtml(summary || 'La votazione è terminata.')}</h2>
    <button id="closeResolution">Continua</button></div>`;
  overlay.classList.remove('hidden');
  $('#closeResolution').onclick = () => overlay.classList.add('hidden');
}

function showResolutionOverlay(summary) {
  const noDeaths = /^Nessuno è morto/i.test(summary || '');
  const overlay = $('#resolutionOverlay');
  overlay.innerHTML = `<div class="resolution-scene ${noDeaths ? 'safe' : 'death'}">
    <div class="sunrise-orb"></div><div class="resolution-kicker">È SORTO IL SOLE</div>
    <h2>${escapeHtml(summary || 'Il villaggio si sveglia.')}</h2>
    <p>${noDeaths ? 'Il villaggio è ancora al completo.' : 'Una nuova giornata comincia nel villaggio.'}</p>
    <button id="closeResolution">Continua</button></div>`;
  overlay.classList.remove('hidden');
  $('#closeResolution').onclick = () => overlay.classList.add('hidden');
}

async function copyRoomCode() {
  try {
    await navigator.clipboard.writeText(state.code);
    toast('Codice copiato');
  } catch {
    const temp = document.createElement('textarea');
    temp.value = state.code;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand('copy');
    temp.remove();
    toast('Codice copiato');
  }
}

function renderStatus() {
  statusCard.className = `panel status-card ${state.phase === 'night' ? 'night-phase' : state.phase === 'day' ? 'day-phase' : ''}`;

  if (state.phase === 'lobby') {
    statusCard.innerHTML = `
      <div class="phase">Lobby</div>
      <h2>Raduna il villaggio</h2>
      <p>Invia questo codice agli amici per farli entrare.</p>
      <div class="room-code-box">
        <div class="room-code-label">CODICE STANZA</div>
        <div class="room-code-large">${escapeHtml(state.code)}</div>
        <button id="copyCodeBtn" class="copy-code-btn">Copia codice</button>
      </div>`;
    $('#copyCodeBtn')?.addEventListener('click', copyRoomCode);
    return;
  }

  if (state.phase === 'ended') {
    const labels = {
      village: 'Vince il Villaggio',
      wolves: 'Vincono i Lupi',
      jester: 'Vince il Giullare',
      mask: 'Vince la Maschera',
      maskJester: 'Vincono la Maschera e il Giullare'
    };
    statusCard.innerHTML = `<div class="phase">Partita conclusa</div><div class="winner">${labels[state.winner] || 'Fine partita'}</div>${state.lastVoteSummary ? `<div class="persistent-result">${escapeHtml(state.lastVoteSummary)}</div>` : ''}`;
    return;
  }

  if (state.phase === 'night') {
    const waiting = Math.max(0, state.nightReadyTotal - state.nightReadyCount);
    statusCard.innerHTML = `
      <div class="phase">Notte ${state.nightNumber}</div>
      <h2>Il villaggio dorme</h2>
      <p>Scegli una sola azione e premi <b>Invia</b>. Quando tutti i giocatori chiamati ad agire avranno inviato, sorgerà automaticamente il sole.</p>
      ${state.lastVoteSummary ? `<div class="persistent-result"><span>Esito votazione</span><b>${escapeHtml(state.lastVoteSummary)}</b></div>` : ''}
      <div class="ready-meter">
        <div class="ready-line"><span>Azioni inviate</span><b>${state.nightReadyCount}/${state.nightReadyTotal}</b></div>
        <div class="ready-track"><div class="ready-fill" style="width:${state.nightReadyTotal ? (state.nightReadyCount / state.nightReadyTotal) * 100 : 0}%"></div></div>
        <div class="small">${waiting ? `Mancano ${waiting} giocator${waiting === 1 ? 'e' : 'i'}.` : 'Tutti hanno inviato.'}</div>
      </div>`;
  } else {
    const noDeaths = /^Nessuno è morto/i.test(state.lastNightSummary || '');
    statusCard.innerHTML = `
      <div class="day-result ${noDeaths ? 'safe' : 'death'}"><div class="phase">Giorno ${state.dayNumber}</div>
      <div class="result-symbol">${noDeaths ? '☀' : '✦'}</div><h2>${escapeHtml(state.lastNightSummary || 'Il villaggio si sveglia')}</h2>
      <p>${noDeaths ? 'La notte è trascorsa senza vittime.' : 'Discutete e scegliete chi eliminare.'}</p></div>`;
  }
}

function renderRole() {
  if (!state.started || !privateState.me.role) {
    roleCard.innerHTML = `<div class="section-title">Ruolo</div><div class="small">${privateState.me.waiting ? 'Sei entrato come spettatore. Riceverai una carta al prossimo Restart.' : 'La carta del tuo ruolo apparirà quando l’host avvia la partita.'}</div>`;
    return;
  }

  const info = ROLE_INFO[privateState.me.role] || {
    name: privateState.me.role,
    image: '/assets/role-villager.png',
    desc: '',
    strategy: 'Osserva attentamente le scelte degli altri giocatori e usa le informazioni del tuo ruolo senza esporti troppo presto.'
  };
  const lover = privateState.me.lover && privateState.loverMate
    ? `<div class="lover-chip">In coppia con ${escapeHtml(privateState.loverMate?.name || '???')}</div>`
    : '';
  const wolfTeam = isWolfRole(privateState.me.role) && privateState.wolfTeam.length > 1
    ? `<div class="wolf-team"><span>Il tuo branco</span>${privateState.wolfTeam.map(w => `<b>${escapeHtml(w.name)}${w.alive ? '' : ' · morto'}</b>`).join('')}</div>`
    : '';
  const maskTarget = privateState.me.role === 'mask' && privateState.maskTarget
    ? `<div class="lover-chip mask-target-chip">Obiettivo: ${escapeHtml(privateState.maskTarget.name)}</div>`
    : '';
  const powerState = ['alphaWolf', 'loneWolf', 'baron', 'archivist', 'judge'].includes(privateState.me.role)
    ? `<div class="power-state ${privateState.me.powerUsed ? 'used' : ''}">${privateState.me.powerUsed ? 'Potere unico già utilizzato' : 'Potere unico ancora disponibile'}</div>`
    : '';
  const insight = privateState.lastInsight
    ? `<div class="result-box insight-box"><b>${escapeHtml(privateState.lastInsight.title)}</b><br>${escapeHtml(privateState.lastInsight.text)}</div>`
    : '';

  roleCard.innerHTML = `
    <div class="player-card-heading"><span>IDENTITÀ SEGRETA</span><strong>${escapeHtml(privateState.me.name)}</strong></div>
    <div class="role-card-layout">
      <div class="role-visual role-visual-${escapeHtml(privateState.me.role)}">
        <div class="role-art-frame">
          <img src="${info.image}" alt="Illustrazione ${escapeHtml(info.name)}">
          <div class="role-card-title">${escapeHtml(info.name)}</div>
          <div class="role-card-parchment"><p>${escapeHtml(info.desc)}</p></div>
        </div>
      </div>
      <div class="role-copy">
        <div class="role-details-heading">Consiglio strategico</div>
        <p class="role-game-note">${escapeHtml(info.strategy)}</p>
        ${lover}
        ${wolfTeam}
        ${maskTarget}
        ${powerState}
        ${insight}
        ${!privateState.me.alive ? '<div class="dead-banner">Sei stato eliminato.</div>' : ''}
      </div>
    </div>`;
}

function livingTargets({ excludeSelf = false, excludeWolves = false, excludeIds = [] } = {}) {
  return state.players.filter(p => {
    if (!p.alive) return false;
    if (excludeSelf && p.id === privateState.me.id) return false;
    if (excludeWolves && privateState.wolfTeam.some(w => w.id === p.id)) return false;
    if (excludeIds.includes(p.id)) return false;
    return true;
  });
}

function selectableTargets(players, selectedId) {
  return `<div class="action-grid">${players.map(p => `
    <button class="target-choice ${selectedId === p.id ? 'selected' : ''}" data-target="${p.id}">
      <span class="target-name">${escapeHtml(p.name)}</span>
      <span class="selection-mark">${selectedId === p.id ? 'SCELTO' : 'SCEGLI'}</span>
    </button>`).join('')}</div>`;
}

function multiSelectableTargets(players, selectedIds) {
  return `<div class="action-grid">${players.map(p => {
    const selectedIndex = selectedIds.indexOf(p.id);
    return `
      <button class="target-choice ${selectedIndex >= 0 ? 'selected' : ''}" data-target="${p.id}">
        <span class="target-name">${escapeHtml(p.name)}</span>
        <span class="selection-mark">${selectedIndex >= 0 ? `${selectedIndex + 1}° SCELTO` : 'SCEGLI'}</span>
      </button>`;
  }).join('')}</div>`;
}

function settingsSummary() {
  const roles = [];
  for (const role of ['seer', 'guard', 'medium', 'jester', 'mythomaniac', 'baron', 'archivist', 'judge', 'mask', 'cursed']) {
    if (state.settings.roles[role]) roles.push(ROLE_INFO[role].name);
  }
  if (state.settings.lovers) roles.push('2 Innamorati');
  const wolfNames = [];
  if (state.settings.wolves) wolfNames.push(`${state.settings.wolves} ${state.settings.wolves === 1 ? 'normale' : 'normali'}`);
  if (state.settings.roles.alphaWolf) wolfNames.push('Lupo Alfa');
  if (state.settings.roles.loneWolf) wolfNames.push('Lupo Solitario');
  return `
    <div class="setup-summary">
      <div><span>Lupi</span><b>${wolfNames.map(escapeHtml).join(', ')}</b></div>
      <div><span>Contadini</span><b>${state.settings.villagers}</b></div>
      <div><span>Speciali</span><b>${roles.length ? roles.map(escapeHtml).join(', ') : 'Nessuno'}</b></div>
      <div><span>Posti totali</span><b>${state.capacity}</b></div>
    </div>`;
}

function renderAction() {
  const isHost = state.hostId === socket.id;

  if (state.phase === 'lobby') {
    actionCard.innerHTML = `
      <div class="section-title">Impostazioni partita</div>
      ${settingsSummary()}
      <div class="small setup-hint">La partita inizierà quando saranno occupati tutti i ${state.capacity} posti configurati.</div>
      ${isHost ? '<button id="startGame" class="primary full-btn">Inizia partita</button>' : '<div class="waiting-host">In attesa che l’host inizi...</div>'}`;

    $('#startGame')?.addEventListener('click', async () => {
      const r = await rpc('startGame');
      if (!r.ok) toast(r.error);
    });
    return;
  }

  if (state.phase === 'ended') {
    const confirmed = privateState.hasRequestedRestart;
    actionCard.innerHTML = `<div class="end-actions"><div><div class="section-title">Fine partita</div><h3>Volete rigiocare?</h3><p>Tutti i giocatori connessi devono confermare. La partita riparte automaticamente quando il contatore è completo.</p><div class="restart-counter"><b>${state.restartReadyCount} / ${state.restartReadyTotal}</b><span>conferme Restart</span></div></div><div class="end-buttons"><button id="restartGame" class="primary" ${confirmed ? 'disabled' : ''}>${confirmed ? 'Confermato ✓' : 'Restart'}</button><button id="newGame">Nuovo gioco</button></div></div>`;
    $('#restartGame')?.addEventListener('click', async () => {
      $('#restartGame').disabled = true;
      const r = await rpc('restartGame');
      if (!r.ok) {
        $('#restartGame').disabled = false;
        toast(r.error);
      }
      else if (r.restarted) toast('Tutti pronti: nuova partita iniziata');
      else toast('Restart confermato: attendi gli altri');
    });
    $('#newGame')?.addEventListener('click', () => {
      let navigating = false;
      const goHome = () => {
        if (navigating) return;
        navigating = true;
        window.location.replace('/');
      };
      socket.emit('leaveRoom', {}, goHome);
      setTimeout(goHome, 500);
    });
    return;
  }

  const ghostBaronCanAct = state.phase === 'night' && privateState.me.role === 'baron' && !privateState.me.alive && !privateState.me.powerUsed;
  if (!privateState.me.alive && !ghostBaronCanAct) {
    actionCard.innerHTML = `<div class="section-title">Spettatore</div><div class="small">${privateState.me.waiting ? 'La partita è già in corso. Puoi seguirla e parteciperai dal prossimo Restart.' : 'Sei eliminato: puoi seguire la partita ma non puoi più agire o votare.'}</div>`;
    return;
  }

  if (state.phase === 'day') {
    const hasVoted = privateState.myVote !== null;
    const judgeCanAct = privateState.me.role === 'judge' && !privateState.me.powerUsed;
    const judgeStatus = state.judgeRepeatPending
      ? `<div class="judge-notice">Il Giudice ha richiesto la ripetizione: se il candidato più votato non è il Giudice, il verdetto verrà annullato.</div>`
      : judgeCanAct ? `<button id="useJudgePower" class="judge-power-btn" type="button">⚖ Usa il potere del Giudice</button>` : '';
    const excludedNames = (state.judgeExcludedCandidates || []).map(id => state.players.find(p => p.id === id)?.name).filter(Boolean);
    actionCard.innerHTML = `
      <div class="day-vote">
        <div class="section-title">Votazione</div>
        <h3 class="action-title">Chi vuoi votare?</h3>
        <p class="action-note">Scegli un giocatore oppure “Nessuno”. Quando tutti i giocatori vivi avranno votato, la fase si chiuderà automaticamente.</p>
        ${state.lastVoteSummary && excludedNames.length ? `<div class="persistent-result"><span>Nuova votazione</span><b>${escapeHtml(state.lastVoteSummary)}</b></div>` : ''}
        ${judgeStatus}
        ${hasVoted ? `<div class="submitted-state vote-submitted"><div class="submitted-check">✓</div><div><b>Voto inviato</b><p>Attendi le scelte degli altri giocatori.</p></div></div>` : `
          ${selectableTargets(livingTargets({ excludeSelf: true, excludeIds: state.judgeExcludedCandidates || [] }), null)}
          <button class="target-choice nobody-choice" data-target="__none__"><span class="target-name">Nessuno</span><span class="selection-mark">NON VOTARE</span></button>`}
        <div class="ready-mini">${state.voteReadyCount} / ${state.voteReadyTotal} voti inviati</div>
      </div>`;

    $('#useJudgePower')?.addEventListener('click', async () => {
      const r = await rpc('useJudgePower');
      if (!r.ok) toast(r.error);
      else toast('Il prossimo verdetto valido verrà ripetuto');
    });

    actionCard.querySelectorAll('[data-target]').forEach(btn => {
      btn.onclick = async () => {
        const r = await rpc('vote', { target: btn.dataset.target });
        if (!r.ok) toast(r.error);
        else if (r.resolved) toast('Tutti hanno votato');
        else toast(btn.dataset.target === '__none__' ? 'Hai scelto di non votare' : 'Voto inviato');
      };
    });
    return;
  }

  renderNightAction();
}

function availableNightAction() {
  const me = privateState.me;
  const mate = privateState.loverMate;

  // Se entrambi gli Innamorati sono vivi, scegliere dove dormire è l'unica azione della notte.
  if (me.lover && mate?.alive) {
    const lovers = state.players.filter(p => p.id === me.id || p.id === mate.id);
    return {
      type: 'loverSleep',
      title: 'Dove dormite stanotte?',
      description: 'Scegli una delle vostre due case. Se scegliete case diverse, il gioco ne sorteggerà casualmente una.',
      targets: lovers,
      sendLabel: 'Invia scelta',
      mateNote: privateState.loverMateSleepChoice
        ? `${escapeHtml(mate.name)} ha già inviato la sua scelta.`
        : `${escapeHtml(mate.name)} non ha ancora inviato.`
    };
  }

  if (isWolfRole(me.role)) {
    const powerKey = me.role === 'alphaWolf' && !me.powerUsed ? 'unstoppable'
      : me.role === 'loneWolf' && !me.powerUsed ? 'override'
        : null;
    return {
      type: 'wolfKill',
      title: 'Scegli la casa da attaccare',
      description: 'Puoi scegliere un solo bersaglio. Dopo “Invia” non potrai cambiare idea.',
      targets: livingTargets({ excludeSelf: true, excludeWolves: true }),
      sendLabel: 'Invia attacco',
      powerKey,
      powerLabel: me.role === 'alphaWolf'
        ? 'Rendi lo sbranamento inarrestabile'
        : me.role === 'loneWolf' ? 'Cambia segretamente la vittima del branco' : null
    };
  }

  if (me.role === 'seer') {
    return {
      type: 'seer',
      title: 'Chi vuoi osservare?',
      description: 'Scegli un giocatore. Dopo l’invio scoprirai se è un Lupo.',
      targets: livingTargets({ excludeSelf: true }),
      sendLabel: 'Invia visione'
    };
  }

  if (me.role === 'guard') {
    return {
      type: 'guard',
      title: 'Quale casa vuoi proteggere?',
      description: 'Scegli un solo giocatore da proteggere per questa notte.',
      targets: livingTargets(),
      sendLabel: 'Invia protezione'
    };
  }

  if (me.role === 'mythomaniac' && !me.powerUsed) {
    return {
      type: 'mythCopy',
      title: 'A chi vuoi rubare il ruolo?',
      description: 'Vedi soltanto i nomi: il ruolo degli altri giocatori resta segreto. Dopo l’invio copierai esattamente la carta del giocatore scelto.',
      targets: livingTargets({ excludeSelf: true }),
      sendLabel: 'Invia imitazione'
    };
  }

  if (me.role === 'archivist' && !me.powerUsed) {
    return {
      type: 'archivistCompare',
      title: 'Quali due giocatori vuoi confrontare?',
      description: 'Scegli due persone. Scoprirai soltanto se appartengono alla stessa fazione oppure a fazioni differenti.',
      targets: livingTargets(),
      multiTargetCount: 2,
      sendLabel: 'Confronta le fazioni'
    };
  }

  if (me.role === 'mask' && !me.powerUsed && state.nightNumber === 1) {
    return {
      type: 'maskChoose',
      title: 'Chi sarà il tuo obiettivo?',
      description: 'Vincerai se questa persona verrà eliminata dal voto mentre sei ancora vivo.',
      targets: livingTargets({ excludeSelf: true }),
      sendLabel: 'Conferma obiettivo'
    };
  }

  if (me.role === 'baron' && !me.powerUsed) {
    const dead = state.players.filter(p => !p.alive);
    if (dead.length) {
      return {
        type: 'baronRevive',
        title: privateState.me.alive ? 'Chi vuoi riportare in vita?' : 'Agisci dal regno dei Fantasmi',
        description: 'Puoi usare questo potere una sola volta. Se vuoi conservarlo per un’altra notte, scegli “Non ancora”.',
        targets: dead,
        sendLabel: 'Riporta in vita',
        passType: 'baronPass',
        passLabel: 'Non ancora · conserva il potere'
      };
    }
  }

  if (me.role === 'medium') {
    const dead = state.players.filter(p => !p.alive);
    if (dead.length) {
      return {
        type: 'medium',
        title: 'Chi vuoi interrogare?',
        description: 'Scegli un morto. Dopo l’invio scoprirai quale ruolo aveva.',
        targets: dead,
        sendLabel: 'Invia consulto'
      };
    }
  }

  return {
    type: 'sleep',
    title: 'Vai a dormire',
    description: 'Questa notte non hai un’azione con bersaglio. Premi “Invia” quando sei pronto.',
    targets: [],
    sendLabel: 'Invia · Dormi'
  };
}

function renderNightAction() {
  const action = availableNightAction();
  const selectedTarget = pendingNightType === action.type ? pendingNightTarget : null;
  const selectedTargets = pendingNightType === action.type ? pendingNightTargets : [];

  if (privateState.hasSubmittedNight) {
    actionCard.innerHTML = `
      <div class="section-title">Azione notturna</div>
      <div class="submitted-state">
        <div class="submitted-check">✓</div>
        <div>
          <b>Azione inviata</b>
          <p>La tua scelta è bloccata per questa notte. Attendi gli altri giocatori.</p>
        </div>
      </div>
      <div class="ready-mini">${state.nightReadyCount} / ${state.nightReadyTotal} pronti</div>`;
    return;
  }

  const needsTarget = action.targets.length > 0;
  const hasRequiredTargets = action.multiTargetCount
    ? selectedTargets.length === action.multiTargetCount
    : !needsTarget || Boolean(selectedTarget);
  const targetsHtml = needsTarget
    ? action.multiTargetCount
      ? multiSelectableTargets(action.targets, selectedTargets)
      : selectableTargets(action.targets, selectedTarget)
    : '<div class="sleep-visual"><span>ZZZ</span><b>Nessun bersaglio da scegliere</b></div>';
  const powerHtml = action.powerKey
    ? `<label class="night-power-toggle"><input id="nightPowerToggle" type="checkbox" ${pendingNightPower ? 'checked' : ''}><span><b>${escapeHtml(action.powerLabel)}</b><small>Una sola volta per partita</small></span></label>`
    : '';

  actionCard.innerHTML = `
    <div class="section-title">La tua unica azione</div>
    <h3 class="action-title">${escapeHtml(action.title)}</h3>
    <p class="action-note">${escapeHtml(action.description)}</p>
    ${action.mateNote ? `<div class="lover-status">${action.mateNote}</div>` : ''}
    ${targetsHtml}
    ${powerHtml}
    <button id="sendNightAction" class="night full-btn spaced-btn" ${hasRequiredTargets ? '' : 'disabled'}>${escapeHtml(action.sendLabel)}</button>
    ${action.passType ? `<button id="passNightAction" class="full-btn spaced-btn">${escapeHtml(action.passLabel)}</button>` : ''}
    <div class="lock-warning">Dopo l’invio non potrai eseguire altre azioni fino al giorno successivo.</div>`;

  actionCard.querySelectorAll('[data-target]').forEach(btn => {
    btn.onclick = () => {
      pendingNightType = action.type;
      if (action.multiTargetCount) {
        if (pendingNightTargets.includes(btn.dataset.target)) {
          pendingNightTargets = pendingNightTargets.filter(id => id !== btn.dataset.target);
        } else if (pendingNightTargets.length < action.multiTargetCount) {
          pendingNightTargets = [...pendingNightTargets, btn.dataset.target];
        } else {
          pendingNightTargets = [...pendingNightTargets.slice(1), btn.dataset.target];
        }
      } else {
        pendingNightTarget = btn.dataset.target;
      }
      renderNightAction();
    };
  });

  $('#nightPowerToggle')?.addEventListener('change', event => {
    pendingNightPower = event.target.checked;
  });

  $('#sendNightAction')?.addEventListener('click', async () => {
    const payload = { type: action.type };
    if (action.multiTargetCount) payload.targets = selectedTargets;
    else if (needsTarget) payload.target = selectedTarget;
    if (action.powerKey) payload[action.powerKey] = pendingNightPower;
    const r = await rpc('submitNightAction', payload);
    if (!r.ok) {
      toast(r.error);
      return;
    }
    pendingNightTarget = null;
    pendingNightTargets = [];
    pendingNightType = null;
    pendingNightPower = false;
    if (r.resolved) toast('Tutti pronti: sorge il sole');
    else toast('Azione inviata e bloccata');
  });

  $('#passNightAction')?.addEventListener('click', async () => {
    const r = await rpc('submitNightAction', { type: action.passType });
    if (!r.ok) toast(r.error);
    else if (r.resolved) toast('Tutti pronti: sorge il sole');
    else toast('Potere conservato per un’altra notte');
  });
}

function renderChat() {
  if (!chatMessages) return;
  const wasNearBottom = chatMessages.scrollHeight - chatMessages.scrollTop - chatMessages.clientHeight < 55;
  const privateChat = privateState.privateChat || null;
  if (!privateChat && activeChatMode === 'private') activeChatMode = 'general';
  const isPrivate = activeChatMode === 'private' && Boolean(privateChat);
  chatPanel.dataset.channel = isPrivate ? privateChat.channel : 'general';
  chatPanel.classList.toggle('has-private-chat', Boolean(privateChat));
  const messages = isPrivate
    ? (Array.isArray(privateChat.messages) ? privateChat.messages : [])
    : (Array.isArray(state.chat) ? state.chat : []);
  const deadChannel = !privateState.me.alive && !privateState.me.waiting;
  const chatTabs = $('#chatTabs');
  chatTabs.classList.toggle('hidden', !privateChat);
  $('#privateChatTab').textContent = privateChat?.label || 'Privata';
  $('#generalChatTab').classList.toggle('active', !isPrivate);
  $('#privateChatTab').classList.toggle('active', isPrivate);
  $('#generalChatTab').setAttribute('aria-selected', String(!isPrivate));
  $('#privateChatTab').setAttribute('aria-selected', String(isPrivate));
  $('#chatChannelLabel').textContent = isPrivate
    ? `Chat ${privateChat.label === 'Branco' ? 'del branco' : 'degli innamorati'}`
    : (deadChannel ? 'Vivi + morti' : 'Chat del villaggio');
  const input = $('#chatInput');
  const sendButton = $('#sendChatBtn');
  const privateReadOnly = isPrivate && !privateChat.canSend;
  input.disabled = privateReadOnly;
  sendButton.disabled = privateReadOnly;
  input.placeholder = privateReadOnly
    ? (privateChat.readOnlyReason || 'Chat privata in sola lettura')
    : isPrivate
      ? `Scrivi nella chat ${privateChat.label.toLowerCase()}…`
      : deadChannel ? 'Scrivi agli altri morti…' : 'Scrivi un messaggio…';
  chatMessages.innerHTML = messages.length
    ? messages.map(message => `<div class="chat-message ${message.playerId === privateState.me.id ? 'mine' : ''} ${message.channel === 'dead' ? 'dead-message' : ''} ${isPrivate ? 'private-message' : ''}"><b>${escapeHtml(message.name)}${message.channel === 'dead' ? ' · MORTI' : ''}</b><span>${escapeHtml(message.text)}</span></div>`).join('')
    : `<div class="chat-empty">${isPrivate ? 'Nessun messaggio privato.' : 'Nessun messaggio. Rompi il ghiaccio.'}</div>`;
  if (wasNearBottom || messages.length <= 1 || lastRenderedChatMode !== activeChatMode) chatMessages.scrollTop = chatMessages.scrollHeight;
  lastRenderedChatMode = activeChatMode;
}

function renderPlayers() {
  playersList.innerHTML = state.players.length
    ? state.players.map(player => `<div class="player-row ${player.waiting ? 'waiting-player' : player.alive ? '' : 'dead-player'}"><div class="player-meta"><span class="dot ${player.waiting ? 'waiting' : player.alive ? '' : 'dead'}"></span><span class="player-name">${escapeHtml(player.name)}</span></div><span class="tag">${player.isHost ? 'HOST · ' : ''}${player.waiting ? 'IN ATTESA' : player.alive ? 'VIVO' : 'MORTO'}</span></div>`).join('')
    : '<div class="chat-empty">Nessun giocatore.</div>';
}
