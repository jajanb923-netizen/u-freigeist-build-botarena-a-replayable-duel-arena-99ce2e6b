// BotArena screens, all driven by the real sealed-bid duel engine:
// (1) Arena live duel with play/pause/step, (2) Replay from a seed with
// the seed and short log hash shown large, (3) round-robin Leaderboard,
// (4) Version comparison of Taktik v1 vs v2 against the same opponents
// on the same seeds, (5) Developer page: the bot interface plus JSON
// export and import of a full duel log. No network requests anywhere.

import {
  DUEL_RULES,
  runSealedBidDuel,
  allOrderResultsInOrder,
  explainWhyOrderWasWonOrLost,
} from './sealed-bid-duel-engine.js';
import { BUILTIN_BOTS, TAKTIK_VERSIONS, builtinBotById } from './builtin-bots-bot-interface.js';
import {
  exportDuelLogToJson,
  downloadDuelLogJsonFile,
  importDuelLogFromJson,
} from './duel-log-export-import.js';

const params = new URLSearchParams(location.search);
const screenEl = document.getElementById('screen');
const tabsEl = document.getElementById('tabs');
const seedChipEl = document.getElementById('seedchip');

const SCREENS = [
  ['arena', '⚔ Arena — live duel'],
  ['replay', '⏮ Replay'],
  ['leaderboard', '🏆 Leaderboard'],
  ['compare', '⇄ Version comparison'],
  ['developer', '</> Developer'],
];

const state = {
  screen: params.get('screen') || 'arena',
  arena: {
    botAId: params.get('a') || 'taktik-v2',
    botBId: params.get('b') || 'marge',
    seed: params.get('seed') || '453',
    step: Number(params.get('step') ?? 40),
    timer: null,
    speedMs: 900,
  },
  replay: {
    botAId: params.get('a') || 'taktik-v2',
    botBId: params.get('b') || 'marge',
    seed: params.get('seed') || '453',
    step: Number(params.get('step') ?? 40),
    importedLog: null,
    importNote: '',
  },
  developerNote: '',
};
state.arena.log = runSealedBidDuel(
  state.arena.seed,
  builtinBotById(state.arena.botAId),
  builtinBotById(state.arena.botBId),
);
state.replay.log = runSealedBidDuel(
  state.replay.seed,
  builtinBotById(state.replay.botAId),
  builtinBotById(state.replay.botBId),
);

const esc = (text) =>
  String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const botOptions = (selectedId) =>
  BUILTIN_BOTS.map(
    (bot) =>
      `<option value="${bot.id}"${bot.id === selectedId ? ' selected' : ''}>${esc(bot.name)} — ${esc(bot.tagline)}</option>`,
  ).join('');

/** Little robot portrait drawn in the bot's own colour (inline SVG). */
function robotAvatarSvg(bot, size = 58) {
  const seedNum = [...bot.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const eyeY = 30 + (seedNum % 3);
  const mouth = seedNum % 2 ? 'M24 46 h16' : 'M24 44 q8 6 16 0';
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <line x1="32" y1="4" x2="32" y2="14" stroke="${bot.color}" stroke-width="3"/>
    <circle cx="32" cy="5" r="4" fill="${bot.color}"/>
    <rect x="10" y="14" width="44" height="40" rx="10" fill="#0a1428" stroke="${bot.color}" stroke-width="3"/>
    <rect x="4" y="28" width="6" height="14" rx="3" fill="${bot.color}"/>
    <rect x="54" y="28" width="6" height="14" rx="3" fill="${bot.color}"/>
    <circle cx="23" cy="${eyeY}" r="4.5" fill="${bot.color}"/>
    <circle cx="41" cy="${eyeY}" r="4.5" fill="${bot.color}"/>
    <path d="${mouth}" stroke="${bot.color}" stroke-width="3" fill="none" stroke-linecap="round"/>
  </svg>`;
}

/** Score, capacity and orders won per bot after `step` revealed orders. */
function duelStateAfterStep(log, step) {
  const results = allOrderResultsInOrder(log);
  const revealed = results.slice(0, step);
  const perBot = new Map(
    log.bots.map((bot) => [bot.id, { score: 0, won: 0, capacity: DUEL_RULES.startingCapacity }]),
  );
  for (const result of revealed) {
    if (result.winnerBotId) {
      const entry = perBot.get(result.winnerBotId);
      entry.score += result.profit;
      entry.won += 1;
    }
  }
  const currentPlaying = step > 30 ? 2 : 1;
  const lastInPlaying = revealed.filter((r) => r.playing === currentPlaying).at(-1);
  if (lastInPlaying) {
    lastInPlaying.bids.forEach((bidEntry, seatIndex) => {
      perBot.get(bidEntry.botId).capacity = lastInPlaying.capacityLeftAfter[seatIndex];
    });
  }
  return { results, revealed, perBot, currentPlaying };
}

function botCardHtml(log, botMeta, step, side) {
  const { results, perBot, currentPlaying } = duelStateAfterStep(log, step);
  const bot = builtinBotById(botMeta.id);
  const mine = perBot.get(botMeta.id);
  const current = step > 0 ? results[step - 1] : null;
  const myBid = current?.bids.find((entry) => entry.botId === botMeta.id);
  const seat = currentPlaying === 1 ? (side === 0 ? 1 : 2) : side === 0 ? 2 : 1;
  const isWinner = current?.winnerBotId === botMeta.id;
  const pips = Array.from({ length: DUEL_RULES.startingCapacity }, (_, i) =>
    `<span class="pip${i < mine.capacity ? ' full' : ''}"></span>`,
  ).join('');
  const bidHtml = !current
    ? `<div class="v">🔒 SEALED</div><div class="sub">hidden bid — step to reveal both together</div>`
    : myBid.reason === 'pass'
      ? `<div class="v">PASS</div><div class="sub">no bid on this order</div>`
      : `<div class="v">${myBid.bid}</div><div class="sub">${
          myBid.valid
            ? isWinner
              ? `wins · profit ${myBid.bid} − cost ${current.cost} = +${current.profit}`
              : 'valid bid, but not the lowest'
            : `invalid: ${esc(myBid.reason.replaceAll('-', ' '))}`
        }</div>`;
  return `<section class="botcard${isWinner ? ' winner' : ''}" style="border-top:6px solid ${bot.color}">
    <div class="bothead">${robotAvatarSvg(bot)}
      <div><div class="botname" style="color:${bot.color}">${esc(botMeta.name)}</div>
      <div class="bottag">${esc(bot.tagline)}</div></div>
      <span class="seatbadge${seat === DUEL_RULES.seatPriority ? '' : ' plain'}">SEAT ${seat}${
        seat === DUEL_RULES.seatPriority ? ' ★ priority' : ''
      }</span>
    </div>
    <div class="scorerow"><span class="score">${mine.score}</span>
      <span class="scorelabel">TOTAL<br>POINTS</span>
      <span class="won">orders won<br><b>${mine.won}</b></span></div>
    <div class="caplabel"><span>CAPACITY LEFT (playing ${currentPlaying})</span><b>${mine.capacity} / 24 units</b></div>
    <div class="pips">${pips}</div>
    <div class="bidbubble${isWinner ? ' winbid pop' : ''}"><div class="k">SEALED BID REVEALED</div>${bidHtml}</div>
  </section>`;
}

function orderCardHtml(log, step) {
  const results = allOrderResultsInOrder(log);
  const current = step > 0 ? results[step - 1] : null;
  const next = results[Math.min(step, 59)];
  const shown = current ?? next;
  const nameById = Object.fromEntries(log.bots.map((bot) => [bot.id, bot.name]));
  const verdict = !current
    ? `Both bots bid in secret…<small>lowest valid bid wins · equal bids → Seat ${DUEL_RULES.seatPriority} priority</small>`
    : current.winnerBotId
      ? `${esc(nameById[current.winnerBotId])} wins <span class="profit">+${current.profit} pts</span>
         <small>${esc(current.decidedBy.replaceAll('-', ' '))} · spends ${current.size} capacity</small>`
      : `No valid bid — order unfilled<small>nobody spends capacity</small>`;
  const finished =
    step >= 60
      ? `<div class="verdict">${log.winnerBotId ? `🏆 ${esc(nameById[log.winnerBotId])} wins the duel` : '🤝 Draw'} ${log.totalScore[0]}–${log.totalScore[1]}<small>both playings, seats swapped · seed ${esc(log.seed)} · log #${log.logHash}</small></div>`
      : '';
  return `<section class="ordercard">
    <div class="k">PLAYING ${shown.playing} OF 2 · SEATS ${shown.playing === 1 ? 'AS DRAWN' : 'SWAPPED'}</div>
    <div class="ordernum">ORDER ${shown.orderNumber}<span style="color:var(--muted);font-size:26px"> / 30</span></div>
    <div class="blocks">${'▣'.repeat(shown.size)}<span style="color:#33456b">${'▣'.repeat(5 - shown.size)}</span></div>
    <div class="orderfacts">
      <span>needs <b>${shown.size} units</b></span>
      <span>ceiling <b style="color:var(--gold)">${shown.priceCeiling} pts</b></span>
      <span>cost <b>${shown.cost} pts</b></span>
    </div>
    <div class="verdict">${verdict}</div>${finished}
  </section>`;
}

function timelineHtml(log, step) {
  const results = allOrderResultsInOrder(log);
  const colorById = Object.fromEntries(
    log.bots.map((bot) => [bot.id, builtinBotById(bot.id).color]),
  );
  const cells = results
    .map((result, i) => {
      const divider = i === 30 ? '<span class="tdiv" title="seats swap"></span>' : '';
      const revealed = i < step;
      const bg = revealed
        ? result.winnerBotId
          ? colorById[result.winnerBotId]
          : '#334155'
        : '#16233f';
      return `${divider}<span class="tcell${i === step - 1 ? ' current' : ''}" style="background:${bg}" title="Playing ${result.playing} order ${result.orderNumber}">${result.orderNumber}</span>`;
    })
    .join('');
  return `<div class="timeline" aria-label="All 60 orders: playing 1, seat swap, playing 2">${cells}</div>`;
}

const RULES_STRIP = `<div class="rules">
  <span class="rule"><b>30 orders</b> per playing</span>
  <span class="rule">size <b>1–5 units</b></span>
  <span class="rule">ceiling <b>8–28 pts</b></span>
  <span class="rule">start <b>24 capacity</b></span>
  <span class="rule">cost <b>3 pts / unit</b></span>
  <span class="rule">bid valid only <b>above cost, ≤ ceiling</b></span>
  <span class="rule"><b>lowest valid bid</b> wins</span>
  <span class="rule">equal bids → <b>Seat 1 priority</b></span>
  <span class="rule">played <b>twice, seats swapped</b></span>
  <span class="rule">higher total wins · equal = <b>draw</b></span>
</div>`;

function stageHtml(log, step) {
  return `<div class="stage">
    ${botCardHtml(log, log.bots[0], step, 0)}
    ${orderCardHtml(log, step)}
    ${botCardHtml(log, log.bots[1], step, 1)}
  </div>${timelineHtml(log, step)}`;
}

function updateSeedChip(log) {
  seedChipEl.innerHTML = `<div class="k">SEED · DUEL-LOG HASH</div>
    <div class="v">${esc(log.seed)} · #${log.logHash}</div>`;
}

/* ---------------- Screen 1: Arena / live duel ---------------- */

function renderArena() {
  const arena = state.arena;
  const log = arena.log;
  updateSeedChip(log);
  screenEl.innerHTML = `<div class="panel">
    <div class="controls">
      <div><label for="botA">BOT A</label><select id="botA">${botOptions(arena.botAId)}</select></div>
      <div style="font-size:24px;font-weight:900;color:var(--gold);padding-bottom:6px">VS</div>
      <div><label for="botB">BOT B</label><select id="botB">${botOptions(arena.botBId)}</select></div>
      <div><label for="seed">SEED</label><input id="seed" type="text" value="${esc(arena.seed)}" size="9"></div>
      <button class="act" id="newDuel">▶ New duel</button>
      <button class="ghost" id="stepBack" ${arena.step <= 0 ? 'disabled' : ''}>⏮ Back</button>
      <button class="ghost" id="playPause">${arena.timer ? '⏸ Pause' : '▶ Play'}</button>
      <button class="ghost" id="stepFwd" ${arena.step >= 60 ? 'disabled' : ''}>Forward ⏭</button>
      <div><label for="speed">SPEED</label><select id="speed">
        ${[1400, 900, 450].map((ms) => `<option value="${ms}"${ms === arena.speedMs ? ' selected' : ''}>${ms === 1400 ? 'slow' : ms === 900 ? 'normal' : 'fast'}</option>`).join('')}
      </select></div>
      <div style="margin-left:auto;font-weight:800;font-size:15px;white-space:nowrap">
        Playing ${arena.step > 30 ? 2 : 1}/2 · order ${Math.min(30, arena.step > 30 ? arena.step - 30 : Math.max(1, arena.step))}/30
        <span style="color:var(--muted)">(${arena.step}/60 revealed)</span></div>
    </div>
    ${stageHtml(log, arena.step)}
    ${RULES_STRIP}
    <div class="devstrip">
      <code>// Developer: a bot is decideBidOrPass(visibleState, rng) → integer bid or null (pass)
function myBot(visibleState) { return visibleState.priceCeiling &gt; visibleState.cost ? visibleState.cost + 1 : null; }</code>
      <button class="ghost" id="exportLog">⬇ Export duel log JSON</button>
      <button class="ghost" id="gotoDev">Bot interface →</button>
    </div>
  </div>`;

  const restart = () => {
    stopArenaTimer();
    arena.botAId = document.getElementById('botA').value;
    arena.botBId = document.getElementById('botB').value;
    arena.seed = document.getElementById('seed').value.trim() || '1';
    arena.log = runSealedBidDuel(arena.seed, builtinBotById(arena.botAId), builtinBotById(arena.botBId));
    arena.step = 0;
    renderArena();
  };
  document.getElementById('newDuel').onclick = restart;
  document.getElementById('botA').onchange = restart;
  document.getElementById('botB').onchange = restart;
  document.getElementById('stepBack').onclick = () => { stopArenaTimer(); arena.step = Math.max(0, arena.step - 1); renderArena(); };
  document.getElementById('stepFwd').onclick = () => { stopArenaTimer(); arena.step = Math.min(60, arena.step + 1); renderArena(); };
  document.getElementById('speed').onchange = (event) => { arena.speedMs = Number(event.target.value); if (arena.timer) { stopArenaTimer(); startArenaTimer(); } };
  document.getElementById('playPause').onclick = () => (arena.timer ? (stopArenaTimer(), renderArena()) : startArenaTimer());
  document.getElementById('exportLog').onclick = () => downloadDuelLogJsonFile(arena.log);
  document.getElementById('gotoDev').onclick = () => showScreen('developer');
}
function startArenaTimer() {
  const arena = state.arena;
  if (arena.step >= 60) arena.step = 0;
  arena.timer = setInterval(() => {
    arena.step = Math.min(60, arena.step + 1);
    if (arena.step >= 60) stopArenaTimer();
    if (state.screen === 'arena') renderArena();
  }, arena.speedMs);
  renderArena();
}
function stopArenaTimer() {
  if (state.arena.timer) clearInterval(state.arena.timer);
  state.arena.timer = null;
}

/* ---------------- Screen 2: Replay ---------------- */

function renderReplay() {
  const replay = state.replay;
  const log = replay.importedLog ?? replay.log;
  updateSeedChip(log);
  const results = allOrderResultsInOrder(log);
  const current = replay.step > 0 ? results[replay.step - 1] : null;
  const nameById = Object.fromEntries(log.bots.map((bot) => [bot.id, bot.name]));
  const ledgerRows = results
    .slice(0, Math.max(replay.step, 1))
    .slice(-8)
    .map((result) => `<tr${result === current ? ' style="background:rgba(251,191,36,.12)"' : ''}>
      <td>P${result.playing} · #${result.orderNumber}</td><td class="num">${result.size}u</td>
      <td class="num">ceil ${result.priceCeiling}</td>
      <td class="num">${result.bids.map((b) => (b.bid ?? 'pass')).join(' vs ')}</td>
      <td>${result.winnerBotId ? `${esc(nameById[result.winnerBotId])} +${result.profit}` : 'unfilled'}</td></tr>`)
    .join('');
  screenEl.innerHTML = `<div class="panel">
    <div style="display:flex;gap:22px;align-items:end;flex-wrap:wrap">
      <div class="bigseed"><span class="k">REPLAY · SEED</span>${esc(log.seed)}</div>
      <div class="bigseed" style="color:var(--gold)"><span class="k">DUEL-LOG HASH</span>#${log.logHash}</div>
      <div style="margin-left:auto" class="controls">
        <div><label for="rBotA">BOT A</label><select id="rBotA">${botOptions(replay.botAId)}</select></div>
        <div><label for="rBotB">BOT B</label><select id="rBotB">${botOptions(replay.botBId)}</select></div>
        <div><label for="rSeed">SEED</label><input id="rSeed" type="text" value="${esc(replay.seed)}" size="9"></div>
        <button class="act" id="loadReplay">Open replay</button>
        <button class="ghost" id="rBack" ${replay.step <= 0 ? 'disabled' : ''}>⏮ Back</button>
        <button class="ghost" id="rFwd" ${replay.step >= 60 ? 'disabled' : ''}>Forward ⏭</button>
      </div>
    </div>
    <p style="margin:6px 0 0">Same seed + same two bots always rebuilds this exact log — hash <b style="color:var(--gold)">#${log.logHash}</b> proves it. Step ${replay.step}/60.</p>
    ${replay.importNote ? `<p class="toast">${esc(replay.importNote)}</p>` : ''}
    ${stageHtml(log, replay.step)}
    <div class="explain"><b>Why this order went that way:</b> ${
      current ? esc(explainWhyOrderWasWonOrLost(current, nameById)) : 'Step forward to reveal the first sealed bids.'
    }</div>
    <div class="cols" style="grid-template-columns:1.2fr .8fr">
      <div><h3>Order ledger (latest revealed)</h3><table><tbody>${ledgerRows}</tbody></table></div>
      <div><h3>Import a duel log</h3>
        <p>Paste an exported JSON log, or pick the file — its hash is recomputed and checked before replay.</p>
        <div class="controls"><input type="file" id="importFile" accept=".json,application/json">
        <button class="ghost" id="exportReplay">⬇ Export this log</button></div>
      </div>
    </div>
  </div>`;
  const load = () => {
    replay.botAId = document.getElementById('rBotA').value;
    replay.botBId = document.getElementById('rBotB').value;
    replay.seed = document.getElementById('rSeed').value.trim() || '1';
    replay.importedLog = null;
    replay.importNote = '';
    replay.log = runSealedBidDuel(replay.seed, builtinBotById(replay.botAId), builtinBotById(replay.botBId));
    replay.step = 0;
    renderReplay();
  };
  document.getElementById('loadReplay').onclick = load;
  document.getElementById('rBack').onclick = () => { replay.step = Math.max(0, replay.step - 1); renderReplay(); };
  document.getElementById('rFwd').onclick = () => { replay.step = Math.min(60, replay.step + 1); renderReplay(); };
  document.getElementById('exportReplay').onclick = () => downloadDuelLogJsonFile(log);
  document.getElementById('importFile').onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const { log: imported, hashMatches } = importDuelLogFromJson(await file.text());
      replay.importedLog = imported;
      replay.step = 60;
      replay.importNote = hashMatches
        ? `Imported log verified: recomputed hash matches #${imported.logHash}.`
        : 'Imported, but the recomputed hash does NOT match the file — treat with suspicion.';
    } catch (error) {
      replay.importNote = `Import failed: ${error.message}`;
    }
    renderReplay();
  };
}

/* ---------------- Screen 3: Leaderboard (round-robin) ---------------- */

const LEADERBOARD_SEEDS = [101, 202, 303, 404, 505];

function computeRoundRobinLeaderboard() {
  const table = new Map(
    BUILTIN_BOTS.map((bot) => [bot.id, { bot, wins: 0, draws: 0, losses: 0, leaguePoints: 0, totalScore: 0, duels: 0 }]),
  );
  for (let i = 0; i < BUILTIN_BOTS.length; i++) {
    for (let j = i + 1; j < BUILTIN_BOTS.length; j++) {
      for (const seed of LEADERBOARD_SEEDS) {
        // Each duel already plays both seat orders (seats swapped).
        const log = runSealedBidDuel(seed, BUILTIN_BOTS[i], BUILTIN_BOTS[j]);
        const a = table.get(BUILTIN_BOTS[i].id);
        const b = table.get(BUILTIN_BOTS[j].id);
        a.duels += 1; b.duels += 1;
        a.totalScore += log.totalScore[0];
        b.totalScore += log.totalScore[1];
        if (log.winnerBotId === null) {
          a.draws += 1; b.draws += 1; a.leaguePoints += 1; b.leaguePoints += 1;
        } else {
          const winner = table.get(log.winnerBotId);
          const loser = winner === a ? b : a;
          winner.wins += 1; winner.leaguePoints += 3; loser.losses += 1;
        }
      }
    }
  }
  return [...table.values()].sort(
    (x, y) => y.leaguePoints - x.leaguePoints || y.totalScore - x.totalScore,
  );
}

function renderLeaderboard() {
  const rows = computeRoundRobinLeaderboard();
  updateSeedChip(state.arena.log);
  const maxPoints = rows[0].leaguePoints || 1;
  screenEl.innerHTML = `<div class="panel">
    <h2>🏆 Leaderboard — round-robin of all ${BUILTIN_BOTS.length} built-in bots</h2>
    <p>Every pair meets on seeds ${LEADERBOARD_SEEDS.join(', ')}; each duel plays the 30 orders twice with
    seats swapped, so both seat orders count. League points: <b>3 per win, 1 per draw</b>.
    ${rows[0].bot.name} leads — capacity (24 units) is scarce, so bots that waste it on poor orders sink.</p>
    <table><thead><tr><th>#</th><th>BOT</th><th class="num">W</th><th class="num">D</th><th class="num">L</th>
      <th class="num">LEAGUE PTS</th><th></th><th class="num">AVG SCORE / DUEL</th><th>STYLE</th></tr></thead>
    <tbody>${rows.map((row, index) => `<tr${index === 0 ? ' class="champ"' : ''}>
      <td>${index === 0 ? '👑 1' : index + 1}</td>
      <td><span class="dot" style="background:${row.bot.color}"></span><b style="color:${row.bot.color}">${row.bot.name}</b></td>
      <td class="num">${row.wins}</td><td class="num">${row.draws}</td><td class="num">${row.losses}</td>
      <td class="num"><b>${row.leaguePoints}</b></td>
      <td><div class="bar"><i style="width:${Math.round((row.leaguePoints / maxPoints) * 100)}%;background:${row.bot.color}"></i></div></td>
      <td class="num">${(row.totalScore / row.duels).toFixed(1)}</td>
      <td style="color:var(--muted)">${esc(row.bot.tagline)}</td></tr>`).join('')}
    </tbody></table>
    ${RULES_STRIP}
    <div class="devstrip"><code>// Reproduce any row: runSealedBidDuel(seed, botA, botB) — deterministic, offline.
exportDuelLogToJson(log)  ·  importDuelLogFromJson(text)  ·  shortHashOfDuelLog(log)</code>
    <button class="ghost" id="gotoCompare">Compare bot versions →</button></div>
  </div>`;
  document.getElementById('gotoCompare').onclick = () => showScreen('compare');
}

/* ---------------- Screen 4: Version comparison ---------------- */

const COMPARE_OPPONENT_IDS = ['sprint', 'marge', 'zufall-fix'];
const COMPARE_SEEDS = [11, 22, 33, 44, 55];

function computeVersionComparison() {
  const [versionX, versionY] = TAKTIK_VERSIONS;
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  for (const opponentId of COMPARE_OPPONENT_IDS) {
    const opponent = builtinBotById(opponentId);
    let scoreX = 0;
    let scoreY = 0;
    let winsX = 0;
    let winsY = 0;
    for (const seed of COMPARE_SEEDS) {
      const logX = runSealedBidDuel(seed, versionX, opponent);
      const logY = runSealedBidDuel(seed, versionY, opponent);
      scoreX += logX.totalScore[0];
      scoreY += logY.totalScore[0];
      if (logX.winnerBotId === versionX.id) winsX += 1;
      if (logY.winnerBotId === versionY.id) winsY += 1;
      const resultsX = allOrderResultsInOrder(logX);
      const resultsY = allOrderResultsInOrder(logY);
      resultsX.forEach((resultX, index) => {
        const resultY = resultsY[index];
        const profitX = resultX.winnerBotId === versionX.id ? resultX.profit : 0;
        const profitY = resultY.winnerBotId === versionY.id ? resultY.profit : 0;
        if (profitX !== profitY || (resultX.winnerBotId === versionX.id) !== (resultY.winnerBotId === versionY.id)) {
          changedOrders.push({
            opponent: opponent.name, seed, playing: resultX.playing,
            orderNumber: resultX.orderNumber, size: resultX.size,
            priceCeiling: resultX.priceCeiling, profitX, profitY,
            delta: profitY - profitX,
          });
        }
      });
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({ opponent, scoreX, scoreY, winsX, winsY, delta: scoreY - scoreX });
  }
  changedOrders.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return { versionX, versionY, perOpponent, changedOrders, totalX, totalY };
}

function renderCompare() {
  const { versionX, versionY, perOpponent, changedOrders, totalX, totalY } = computeVersionComparison();
  updateSeedChip(state.arena.log);
  const delta = totalY - totalX;
  screenEl.innerHTML = `<div class="panel">
    <h2>⇄ Version comparison — ${versionX.name} vs ${versionY.name}</h2>
    <p>Both versions face the <b>same three opponents</b> on the <b>same seeds</b> (${COMPARE_SEEDS.join(', ')});
    every duel plays both seat orders. ${versionY.name} adapts to remaining capacity and orders left and
    spends leftover capacity in the endgame; ${versionX.name} bids a fixed share and lets capacity expire.</p>
    <div class="cols" style="margin-top:4px">
      <div class="botcard" style="border-top:6px solid ${versionX.color}">
        <div class="bothead">${robotAvatarSvg(versionX)}<div>
          <div class="botname" style="color:${versionX.color}">${versionX.name}</div>
          <div class="bottag">${esc(versionX.tagline)}</div></div></div>
        <div class="scorerow"><span class="score">${totalX}</span><span class="scorelabel">TOTAL POINTS<br>15 DUELS</span>
        <span class="won">avg / duel<br><b>${(totalX / 15).toFixed(1)}</b></span></div>
      </div>
      <div class="botcard winner" style="border-top:6px solid ${versionY.color}">
        <div class="bothead">${robotAvatarSvg(versionY)}<div>
          <div class="botname" style="color:${versionY.color}">${versionY.name}</div>
          <div class="bottag">${esc(versionY.tagline)}</div></div>
          <span class="seatbadge">${delta >= 0 ? '+' : ''}${delta} PTS vs v1</span></div>
        <div class="scorerow"><span class="score">${totalY}</span><span class="scorelabel">TOTAL POINTS<br>15 DUELS</span>
        <span class="won">avg / duel<br><b>${(totalY / 15).toFixed(1)}</b></span></div>
      </div>
    </div>
    <table style="margin-top:12px"><thead><tr><th>OPPONENT (same seeds)</th>
      <th class="num">${versionX.name} PTS</th><th class="num">${versionY.name} PTS</th>
      <th class="num">DIFFERENCE</th><th class="num">DUELS WON v1 → v2</th></tr></thead>
    <tbody>${perOpponent.map((row) => `<tr>
      <td><span class="dot" style="background:${row.opponent.color}"></span><b>${row.opponent.name}</b></td>
      <td class="num">${row.scoreX}</td><td class="num">${row.scoreY}</td>
      <td class="num ${row.delta >= 0 ? 'delta-up' : 'delta-down'}">${row.delta >= 0 ? '+' : ''}${row.delta}</td>
      <td class="num">${row.winsX} → ${row.winsY} of ${COMPARE_SEEDS.length}</td></tr>`).join('')}
    </tbody></table>
    <h3>Orders where the result changed (${changedOrders.length} of ${15 * 60} — biggest swings first)</h3>
    <div class="scroll"><table><thead><tr><th>OPPONENT</th><th>SEED</th><th>ORDER</th>
      <th class="num">${versionX.name} PROFIT</th><th class="num">${versionY.name} PROFIT</th><th class="num">Δ</th></tr></thead>
    <tbody>${changedOrders.slice(0, 40).map((row) => `<tr>
      <td>${esc(row.opponent)}</td><td>${row.seed}</td>
      <td>playing ${row.playing} · #${row.orderNumber} (${row.size}u, ceiling ${row.priceCeiling})</td>
      <td class="num">${row.profitX}</td><td class="num">${row.profitY}</td>
      <td class="num ${row.delta >= 0 ? 'delta-up' : 'delta-down'}">${row.delta >= 0 ? '+' : ''}${row.delta}</td></tr>`).join('')}
    </tbody></table></div>
  </div>`;
}

/* ---------------- Screen 5: Developer page ---------------- */

function renderDeveloper() {
  const log = state.arena.log;
  updateSeedChip(log);
  screenEl.innerHTML = `<div class="panel">
    <h2>&lt;/&gt; Developer — bot interface, log export &amp; import</h2>
    <div class="cols" style="margin-top:2px">
      <div>
        <h3>The bot interface</h3>
        <p>A bot is a JavaScript function that receives the <b>visible state</b> and returns a
        hidden integer bid, <code>{ bid: n }</code>, or <code>null</code> to pass. It never sees the
        rival's bid or capacity. <code>rng()</code> is a seeded pseudo-random source, so even a
        random bot replays exactly.</p>
        <pre>function decideBidOrPass(visibleState, rng) {
  const { orderSize, priceCeiling, cost,
          myCapacityLeft, ordersRemainingAfterThis,
          mySeat, iHoldSeatPriority } = visibleState;
  if (myCapacityLeft &lt; orderSize) return null;   // pass
  if (priceCeiling &lt;= cost) return null;          // no valid bid
  return cost + 1;  // integer, above cost, ≤ ceiling
}</pre>
        <table><tbody>
          <tr><td><code>orderSize</code></td><td>1–5 capacity units</td></tr>
          <tr><td><code>priceCeiling</code></td><td>8–28 points, the most this order pays</td></tr>
          <tr><td><code>cost</code></td><td>3 × orderSize — a valid bid is above this</td></tr>
          <tr><td><code>myCapacityLeft</code></td><td>your units left (start: 24 per playing)</td></tr>
          <tr><td><code>ordersRemainingAfterThis</code></td><td>for endgame play</td></tr>
          <tr><td><code>iHoldSeatPriority</code></td><td>equal bids go to Seat 1</td></tr>
        </tbody></table>
        <h3>Add your own bot</h3>
        <p>Copy the shape above into <code>game/src/builtin-bots-bot-interface.js</code>, add it to
        <code>BUILTIN_BOTS</code> with an id, name, tagline and colour — it appears in every picker,
        the leaderboard and the replay at once. No build step; reload the page.</p>
      </div>
      <div>
        <h3>Export / import a full duel log (JSON)</h3>
        <p>Current arena duel: <b>${esc(log.bots[0].name)} vs ${esc(log.bots[1].name)}</b>,
        seed <b>${esc(log.seed)}</b>, hash <b style="color:var(--gold)">#${log.logHash}</b>,
        final ${log.totalScore[0]}–${log.totalScore[1]}${log.winnerBotId ? '' : ' (draw)'}.
        The log holds the rules, all 30 orders and both playings with every bid,
        capacity and score step.</p>
        <div class="controls">
          <button class="act" id="devExport">⬇ Export duel log JSON</button>
          <button class="ghost" id="devCopy">Copy JSON</button>
          <input type="file" id="devImportFile" accept=".json,application/json">
        </div>
        <textarea id="devLogText" rows="9" style="width:100%;margin-top:10px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px"
          placeholder="…or paste a duel-log JSON here, then import it into the replay."></textarea>
        <div class="controls" style="margin-top:8px">
          <button class="ghost" id="devImportText">Import pasted log → replay</button>
          <span class="toast" id="devNote">${esc(state.developerNote)}</span>
        </div>
        <h3>Determinism contract</h3>
        <p><code>runSealedBidDuel(seed, botA, botB)</code> is pure: orders come from the seed,
        each bot's <code>rng</code> is seeded per duel, playing, seat and order, and
        <code>shortHashOfDuelLog(log)</code> fingerprints the result. Import recomputes the
        hash and refuses logs whose shape is wrong.</p>
      </div>
    </div>
  </div>`;
  const importText = (text) => {
    try {
      const { log: imported, hashMatches } = importDuelLogFromJson(text);
      state.replay.importedLog = imported;
      state.replay.step = 60;
      state.replay.importNote = hashMatches
        ? `Imported log verified: recomputed hash matches #${imported.logHash}.`
        : 'Imported, but the recomputed hash does NOT match the file.';
      showScreen('replay');
    } catch (error) {
      state.developerNote = `Import failed: ${error.message}`;
      renderDeveloper();
    }
  };
  document.getElementById('devExport').onclick = () => downloadDuelLogJsonFile(log);
  document.getElementById('devCopy').onclick = async () => {
    document.getElementById('devLogText').value = exportDuelLogToJson(log);
    state.developerNote = 'Full duel-log JSON is in the box below — copy it anywhere.';
    renderDeveloper();
    document.getElementById('devLogText').value = exportDuelLogToJson(log);
  };
  document.getElementById('devImportText').onclick = () =>
    importText(document.getElementById('devLogText').value);
  document.getElementById('devImportFile').onchange = async (event) => {
    const file = event.target.files[0];
    if (file) importText(await file.text());
  };
}

/* ---------------- Navigation ---------------- */

const RENDERERS = {
  arena: renderArena,
  replay: renderReplay,
  leaderboard: renderLeaderboard,
  compare: renderCompare,
  developer: renderDeveloper,
};

function showScreen(name) {
  if (name !== 'arena') stopArenaTimer();
  state.screen = RENDERERS[name] ? name : 'arena';
  tabsEl.innerHTML = SCREENS.map(
    ([id, label]) =>
      `<button data-screen="${id}" class="${id === state.screen ? 'active' : ''}">${label}</button>`,
  ).join('');
  tabsEl.querySelectorAll('button').forEach((button) => {
    button.onclick = () => showScreen(button.dataset.screen);
  });
  RENDERERS[state.screen]();
}

showScreen(state.screen);
