// BotArena sealed-bid duel engine: 30 delivery orders (1-5 capacity units,
// price ceiling 8-28 points), each bot starts with 24 capacity, cost is
// 3 points per capacity unit, the lowest valid bid wins, equal bids go to
// the fixed seat priority (Seat 1), and every order sequence is played
// twice with the seats swapped. Pure and deterministic: the same seed and
// the same two bots always produce exactly the same duel log.

export const DUEL_RULES = Object.freeze({
  ordersPerPlaying: 30,
  playingsPerDuel: 2,
  orderSizeMin: 1,
  orderSizeMax: 5,
  priceCeilingMin: 8,
  priceCeilingMax: 28,
  startingCapacity: 24,
  costPerCapacityUnit: 3,
  seatPriority: 1, // fixed: on equal valid bids, Seat 1 wins the order
});

/** Deterministic 32-bit hash of a seed string (xmur3-style). */
export function hashSeedString(seedText) {
  let h = 1779033703 ^ String(seedText).length;
  const text = String(seedText);
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

/** Deterministic seeded pseudo-random generator (mulberry32). */
export function seededRandomFromSeed(seedText) {
  let state = hashSeedString(seedText) || 1;
  return function nextSeededRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 delivery orders of a duel, generated from the seed alone. */
export function generateOrderSequenceFromSeed(seed) {
  const random = seededRandomFromSeed(`botarena-orders:${seed}`);
  const orders = [];
  for (let i = 0; i < DUEL_RULES.ordersPerPlaying; i++) {
    const size =
      DUEL_RULES.orderSizeMin +
      Math.floor(random() * (DUEL_RULES.orderSizeMax - DUEL_RULES.orderSizeMin + 1));
    const priceCeiling =
      DUEL_RULES.priceCeilingMin +
      Math.floor(
        random() * (DUEL_RULES.priceCeilingMax - DUEL_RULES.priceCeilingMin + 1),
      );
    orders.push({ orderNumber: i + 1, size, priceCeiling });
  }
  return orders;
}

/**
 * Why a submitted bid counts or not. A bid is valid only if it is an
 * integer above the bot's cost (3 points per capacity unit), not above
 * the price ceiling, and the bot has enough capacity left. `null` is a
 * pass. Anything else is an invalid bid and wins nothing.
 */
export function judgeBidValidity(bid, order, capacityLeft) {
  const cost = order.size * DUEL_RULES.costPerCapacityUnit;
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not-an-integer' };
  if (capacityLeft < order.size) return { valid: false, reason: 'not-enough-capacity' };
  if (bid <= cost) return { valid: false, reason: 'not-above-cost' };
  if (bid > order.priceCeiling) return { valid: false, reason: 'above-price-ceiling' };
  return { valid: true, reason: 'valid' };
}

/**
 * One playing of the 30 orders. `seatBots[0]` sits in Seat 1 (it holds the
 * fixed seat priority on equal bids), `seatBots[1]` in Seat 2. Each bot
 * sees only the order size, the price ceiling and its own remaining
 * capacity (plus public counters) and returns a hidden integer bid or a
 * pass; both bids are revealed together after both are in.
 */
export function playOnePlayingOfThirtyOrders(seed, orders, seatBots, playingNumber) {
  const capacityLeft = [DUEL_RULES.startingCapacity, DUEL_RULES.startingCapacity];
  const score = [0, 0];
  const orderResults = [];

  for (const order of orders) {
    const cost = order.size * DUEL_RULES.costPerCapacityUnit;
    const bids = seatBots.map((bot, seatIndex) => {
      const visibleState = Object.freeze({
        orderNumber: order.orderNumber,
        ordersRemainingAfterThis: DUEL_RULES.ordersPerPlaying - order.orderNumber,
        orderSize: order.size,
        priceCeiling: order.priceCeiling,
        costPerCapacityUnit: DUEL_RULES.costPerCapacityUnit,
        cost,
        myCapacityLeft: capacityLeft[seatIndex],
        mySeat: seatIndex + 1,
        iHoldSeatPriority: seatIndex + 1 === DUEL_RULES.seatPriority,
      });
      const rng = seededRandomFromSeed(
        `botarena-bot:${seed}:${playingNumber}:${bot.id}:seat${seatIndex + 1}:order${order.orderNumber}`,
      );
      const answer = bot.decideBidOrPass(visibleState, rng);
      return answer && typeof answer === 'object' ? answer.bid ?? null : answer ?? null;
    });

    const judged = bids.map((bid, seatIndex) =>
      judgeBidValidity(bid, order, capacityLeft[seatIndex]),
    );

    let winnerSeat = null;
    let decidedBy = 'no-valid-bid';
    const validSeats = [0, 1].filter((seatIndex) => judged[seatIndex].valid);
    if (validSeats.length === 1) {
      winnerSeat = validSeats[0];
      decidedBy = 'only-valid-bid';
    } else if (validSeats.length === 2) {
      if (bids[0] === bids[1]) {
        winnerSeat = DUEL_RULES.seatPriority - 1;
        decidedBy = 'equal-bids-seat-priority';
      } else {
        winnerSeat = bids[0] < bids[1] ? 0 : 1;
        decidedBy = 'lowest-valid-bid';
      }
    }

    let profit = 0;
    if (winnerSeat !== null) {
      profit = bids[winnerSeat] - cost;
      capacityLeft[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }

    orderResults.push({
      playing: playingNumber,
      orderNumber: order.orderNumber,
      size: order.size,
      priceCeiling: order.priceCeiling,
      cost,
      bids: [
        { seat: 1, botId: seatBots[0].id, bid: bids[0], ...judged[0] },
        { seat: 2, botId: seatBots[1].id, bid: bids[1], ...judged[1] },
      ],
      winnerSeat: winnerSeat === null ? null : winnerSeat + 1,
      winnerBotId: winnerSeat === null ? null : seatBots[winnerSeat].id,
      decidedBy,
      profit,
      capacityLeftAfter: [...capacityLeft],
      scoreAfter: [...score],
    });
  }

  return { playing: playingNumber, orderResults, finalScore: score, capacityLeft };
}

/**
 * A full duel: the same 30-order sequence played twice, seats swapped for
 * the second playing, each bot starting each playing with 24 capacity.
 * The higher total score wins the duel; equal totals are a draw.
 */
export function runSealedBidDuel(seed, botA, botB) {
  const orders = generateOrderSequenceFromSeed(seed);
  const first = playOnePlayingOfThirtyOrders(seed, orders, [botA, botB], 1);
  const second = playOnePlayingOfThirtyOrders(seed, orders, [botB, botA], 2);

  // Totals are reported per bot (A first), whichever seat it sat in.
  const totalScore = [
    first.finalScore[0] + second.finalScore[1],
    first.finalScore[1] + second.finalScore[0],
  ];
  const winnerBotId =
    totalScore[0] === totalScore[1]
      ? null
      : totalScore[0] > totalScore[1]
        ? botA.id
        : botB.id;

  const log = {
    format: 'botarena-duel-log/1',
    seed: String(seed),
    rules: { ...DUEL_RULES },
    bots: [
      { id: botA.id, name: botA.name, version: botA.version ?? null },
      { id: botB.id, name: botB.name, version: botB.version ?? null },
    ],
    orders,
    playings: [first, second],
    totalScore,
    winnerBotId,
    result: winnerBotId === null ? 'draw' : 'win',
  };
  log.logHash = shortHashOfDuelLog(log);
  return log;
}

/** Short stable hash of a duel log, shown beside the seed on replay. */
export function shortHashOfDuelLog(log) {
  const { logHash, ...withoutHash } = log;
  const text = JSON.stringify(withoutHash);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')
  ).slice(0, 12);
}

/** Flat list of all 60 order results of a duel, in the order they happened. */
export function allOrderResultsInOrder(log) {
  return [...log.playings[0].orderResults, ...log.playings[1].orderResults];
}

/** Human sentence for why an order went the way it did (replay screen). */
export function explainWhyOrderWasWonOrLost(orderResult, botNameById) {
  const [a, b] = orderResult.bids;
  const name = (bidEntry) => botNameById[bidEntry.botId] ?? bidEntry.botId;
  const describe = (bidEntry) =>
    bidEntry.reason === 'pass'
      ? `${name(bidEntry)} passed`
      : bidEntry.valid
        ? `${name(bidEntry)} bid ${bidEntry.bid}`
        : `${name(bidEntry)}'s bid ${bidEntry.bid} was invalid (${bidEntry.reason.replaceAll('-', ' ')})`;
  const head = `${describe(a)}; ${describe(b)}.`;
  if (orderResult.winnerBotId === null) {
    return `${head} No valid bid, so the order goes to nobody and no capacity is spent.`;
  }
  const winner = orderResult.bids[orderResult.winnerSeat - 1];
  const why =
    orderResult.decidedBy === 'lowest-valid-bid'
      ? 'the lowest valid bid wins'
      : orderResult.decidedBy === 'equal-bids-seat-priority'
        ? `equal bids, so the fixed seat priority (Seat ${DUEL_RULES.seatPriority}) decides`
        : 'it was the only valid bid';
  return `${head} ${name(winner)} wins because ${why}: profit ${winner.bid} − cost ${orderResult.cost} = ${orderResult.profit} points, capacity −${orderResult.size}.`;
}
