// BotArena bot interface and the built-in reference bots.
// A bot is a JavaScript function `decideBidOrPass(visibleState, rng)` that
// receives only what a bot may see — the order size, the price ceiling,
// its own remaining capacity, its seat and public counters — and returns
// a hidden integer bid, `{ bid: n }`, or `null` to pass. `rng` is a seeded
// pseudo-random source, so a bot that uses it stays deterministic: the
// same seed and the same two bots always produce the same duel log.

/**
 * The bot interface, as a worked example. Copy this shape to add a bot:
 * return an integer above `visibleState.cost` and at most
 * `visibleState.priceCeiling`, or `null` to pass.
 */
export function exampleBotInterfaceDecideBidOrPass(visibleState, rng) {
  const { cost, priceCeiling, orderSize, myCapacityLeft } = visibleState;
  if (myCapacityLeft < orderSize) return null; // cannot carry this order
  if (priceCeiling <= cost) return null; // no bid above cost can be valid
  return cost + 1 + Math.floor(rng() * Math.max(1, priceCeiling - cost));
}

const clampBid = (bid, visibleState) =>
  Math.max(visibleState.cost + 1, Math.min(visibleState.priceCeiling, Math.round(bid)));

const canBid = (visibleState) =>
  visibleState.myCapacityLeft >= visibleState.orderSize &&
  visibleState.priceCeiling > visibleState.cost;

/** Sprint: bids just above cost to win volume, spends capacity early. */
export function sprintBotBidsLowToWinVolume(visibleState) {
  if (!canBid(visibleState)) return null;
  const headroom = visibleState.priceCeiling - visibleState.cost;
  if (visibleState.orderSize >= 4) return null; // volume of small orders only
  const margin = Math.max(2, Math.ceil(headroom * 0.16));
  return clampBid(visibleState.cost + margin, visibleState);
}

/** Marge: bids close to the ceiling and only when the margin is fat. */
export function margeBotBidsForMargin(visibleState) {
  if (!canBid(visibleState)) return null;
  const headroom = visibleState.priceCeiling - visibleState.cost;
  if (headroom < 6) return null;
  return clampBid(visibleState.cost + Math.ceil(headroom * 0.55), visibleState);
}

/**
 * Taktik v1: a fixed share of the headroom, no sense of the endgame.
 * Kept as the "old version" for the version-comparison screen.
 */
export function taktikVersionOneFixedMarginBot(visibleState) {
  if (!canBid(visibleState)) return null;
  const headroom = visibleState.priceCeiling - visibleState.cost;
  if (headroom < 2) return null;
  return clampBid(visibleState.cost + Math.ceil(headroom * 0.42), visibleState);
}

/**
 * Taktik v2: adapts to remaining capacity and orders left. Capacity is
 * scarce (24 units for 30 orders), so early it only spends on orders
 * whose margin per capacity unit is rich and bids a modest share; as the
 * playing runs out it bids keener and finally spends whatever is left
 * rather than letting capacity expire unused.
 */
export function taktikVersionTwoAdaptiveBot(visibleState) {
  if (!canBid(visibleState)) return null;
  const { cost, priceCeiling, orderSize, myCapacityLeft, ordersRemainingAfterThis } =
    visibleState;
  const headroom = priceCeiling - cost;
  const marginPerUnit = headroom / orderSize;
  const ordersLeft = ordersRemainingAfterThis + 1;
  // Capacity that would go unused if this order is skipped for good.
  const endgamePressure = myCapacityLeft / Math.max(1, ordersLeft * 2.2);

  if (ordersLeft <= 4) {
    // Endgame: unused capacity is worth nothing, bid to win anything.
    return clampBid(cost + 1, visibleState);
  }
  if (endgamePressure < 0.55 && marginPerUnit < 2.8) return null; // save capacity for rich orders
  if (marginPerUnit < 1.4) return null; // poor value for the capacity
  const share = endgamePressure > 1 ? 0.18 : endgamePressure > 0.75 ? 0.3 : 0.42;
  return clampBid(cost + Math.max(1, Math.ceil(headroom * share)), visibleState);
}

/** Zufall-fix: seeded pseudo-random bids — wild, but perfectly replayable. */
export function zufallFixSeededPseudoRandomBot(visibleState, rng) {
  if (!canBid(visibleState)) return null;
  const span = visibleState.priceCeiling - visibleState.cost;
  if (span / visibleState.orderSize < 1 && rng() < 0.7) return null;
  if (rng() < 0.08) return null;
  return clampBid(visibleState.cost + 1 + Math.floor(rng() * Math.max(2, span * 0.4)), visibleState);
}

/** Sniper: passes almost everything, pounces on rich margin per unit. */
export function sniperBotHuntsRichMarginPerUnit(visibleState) {
  if (!canBid(visibleState)) return null;
  const headroom = visibleState.priceCeiling - visibleState.cost;
  if (headroom / visibleState.orderSize < 2.4) return null;
  return clampBid(visibleState.cost + Math.max(2, Math.ceil(headroom * 0.25)), visibleState);
}

/** Wall: names its price at the ceiling and dares the rival to undercut. */
export function wallBotBidsAtTheCeiling(visibleState) {
  if (!canBid(visibleState)) return null;
  const headroom = visibleState.priceCeiling - visibleState.cost;
  if (headroom < 14) return null;
  return visibleState.priceCeiling;
}

/** All built-in reference bots shipped with the app (deterministic). */
export const BUILTIN_BOTS = Object.freeze([
  {
    id: 'sprint',
    name: 'SPRINT',
    tagline: 'Bids low, wins volume',
    color: '#22d3ee',
    decideBidOrPass: sprintBotBidsLowToWinVolume,
  },
  {
    id: 'marge',
    name: 'MARGE',
    tagline: 'Bids for fat margin',
    color: '#f472b6',
    decideBidOrPass: margeBotBidsForMargin,
  },
  {
    id: 'taktik-v2',
    name: 'TAKTIK v2',
    version: 'v2',
    tagline: 'Adapts to capacity & orders left',
    color: '#a3e635',
    decideBidOrPass: taktikVersionTwoAdaptiveBot,
  },
  {
    id: 'zufall-fix',
    name: 'ZUFALL-FIX',
    tagline: 'Seeded pseudo-random',
    color: '#fbbf24',
    decideBidOrPass: zufallFixSeededPseudoRandomBot,
  },
  {
    id: 'sniper',
    name: 'SNIPER',
    tagline: 'Only rich margin per unit',
    color: '#c084fc',
    decideBidOrPass: sniperBotHuntsRichMarginPerUnit,
  },
  {
    id: 'wall',
    name: 'WALL',
    tagline: 'Bids at the ceiling',
    color: '#fb7185',
    decideBidOrPass: wallBotBidsAtTheCeiling,
  },
]);

/** The two Taktik versions the version-comparison screen runs head to head. */
export const TAKTIK_VERSIONS = Object.freeze([
  {
    id: 'taktik-v1',
    name: 'TAKTIK v1',
    version: 'v1',
    tagline: 'Fixed 42% margin, no endgame',
    color: '#94a3b8',
    decideBidOrPass: taktikVersionOneFixedMarginBot,
  },
  BUILTIN_BOTS.find((bot) => bot.id === 'taktik-v2'),
]);

export function builtinBotById(botId) {
  return (
    BUILTIN_BOTS.find((bot) => bot.id === botId) ??
    TAKTIK_VERSIONS.find((bot) => bot.id === botId) ??
    BUILTIN_BOTS[0]
  );
}
