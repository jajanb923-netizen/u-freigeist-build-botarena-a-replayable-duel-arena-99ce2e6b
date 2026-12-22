// BotArena duel-log export and import: the full JSON log of a duel
// (seed, rules, both bots, all 30 orders, both playings with every bid,
// capacity and score step, totals and the short log hash) can be exported
// to a file or the clipboard and imported back into the replay screen,
// where its hash is recomputed and checked before it is trusted.

import { shortHashOfDuelLog } from './sealed-bid-duel-engine.js';

/** Serialize a full duel log to pretty JSON for export. */
export function exportDuelLogToJson(log) {
  return JSON.stringify(log, null, 2);
}

/** Download the full duel log as a .json file (developer page). */
export function downloadDuelLogJsonFile(log) {
  const blob = new Blob([exportDuelLogToJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `botarena-duel-seed-${log.seed}-log-${log.logHash}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Parse and validate an imported duel-log JSON text. Returns
 * `{ log, hashMatches }`; throws an Error with a readable message when
 * the text is not a BotArena duel log.
 */
export function importDuelLogFromJson(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('That is not valid JSON.');
  }
  if (!parsed || parsed.format !== 'botarena-duel-log/1') {
    throw new Error('Not a BotArena duel log (missing format "botarena-duel-log/1").');
  }
  if (!Array.isArray(parsed.orders) || parsed.orders.length !== 30) {
    throw new Error('A duel log must hold exactly 30 orders.');
  }
  if (!Array.isArray(parsed.playings) || parsed.playings.length !== 2) {
    throw new Error('A duel log must hold both playings (seats swapped).');
  }
  for (const playing of parsed.playings) {
    if (!Array.isArray(playing.orderResults) || playing.orderResults.length !== 30) {
      throw new Error('Each playing must hold 30 order results.');
    }
  }
  if (!Array.isArray(parsed.bots) || parsed.bots.length !== 2) {
    throw new Error('A duel log must name both bots.');
  }
  const recomputed = shortHashOfDuelLog(parsed);
  return { log: parsed, hashMatches: recomputed === parsed.logHash, recomputedHash: recomputed };
}
