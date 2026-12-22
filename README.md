[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/jajanb923-netizen/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/jajanb923-netizen/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

# BotArena — a replayable duel arena for autonomous bots

Entry for the make.fun bounty
[Build BotArena: a replayable duel arena for autonomous bots](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

Two bot strategies bid sealed on delivery orders. Watch a duel live, replay a
loss order by order from its seed, check the round-robin leaderboard, and
compare two versions of your own bot on identical tasks. Everything runs
offline in desktop Chrome from static files — no build step, no network
requests, no sign-in, no real money.

## How to open the app

Serve the `game/` folder with any static HTTP server (ES modules do not load
from a double-clicked file), for example from this repository root:

```sh
node serve.ts        # then open http://localhost:8080
```

or `python3 -m http.server -d game 8080`. The app itself is `game/index.html`
plus the modules in `game/src/`.

## The duel rules (exactly as briefed)

- A duel has exactly **30 delivery orders**. Each order needs **1–5 capacity
  units** and pays at most **8–28 points** (its price ceiling).
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the price ceiling and their own
  remaining capacity. Each submits one hidden integer bid, or passes.
- A bid is valid only if it is **above the bot's cost (3 points per capacity
  unit)**, **not above the price ceiling**, and the bot has enough capacity.
- The **lowest valid bid wins**; on equal bids the fixed seat priority
  (**Seat 1**, shown in the app) decides. No valid bid: the order goes to
  nobody and no capacity is spent.
- The winner spends the capacity and earns **its bid minus its cost**.
- Every order sequence is played **twice with the seats swapped** (capacity
  reset to 24 for the second playing). The higher total score wins the duel;
  equal totals are a draw.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward and back through all 60 orders with both bids, the winner,
   capacity left and the running score visible.
2. **Replay** — open any finished duel from its seed and step through every
   order, with the seed and the short duel-log hash shown large and a plain
   sentence explaining why each order was won or lost. Exported logs can be
   imported here; their hash is recomputed and checked.
3. **Leaderboard** — round-robin of all six built-in bots (each pair, both
   seat orders, five seeds) with wins, draws, losses, league points
   (3 per win, 1 per draw) and average score.
4. **Version comparison** — Taktik v1 vs Taktik v2 against the same three
   opponents on the same seeds: the score difference per opponent and the
   list of orders where the result changed.
5. **Developer page** — the bot interface (below) plus JSON export and import
   of a full duel log.

Determinism: the same seed and the same two bots always produce exactly the
same duel log. The replay screen shows the seed and a short hash of the log.

## Built-in bots

Six deterministic reference bots ship with the app: **SPRINT** (bids low to
win volume), **MARGE** (bids for margin), **TAKTIK v2** (adapts to remaining
capacity and orders left), **ZUFALL-FIX** (seeded pseudo-random), **SNIPER**
(only rich margin per capacity unit) and **WALL** (bids at the ceiling).
TAKTIK v1, the fixed-margin predecessor, is kept for the version comparison.

## The bot interface

A bot is a JavaScript function that receives the visible state and a seeded
pseudo-random source, and returns a hidden integer bid, `{ bid: n }`, or
`null` to pass:

```js
function decideBidOrPass(visibleState, rng) {
  const { orderSize, priceCeiling, cost, myCapacityLeft,
          ordersRemainingAfterThis, mySeat, iHoldSeatPriority } = visibleState;
  if (myCapacityLeft < orderSize) return null;  // cannot carry it: pass
  if (priceCeiling <= cost) return null;         // no bid above cost is valid
  return cost + 1;                               // integer, above cost, ≤ ceiling
}
```

`visibleState` holds only what a bot may see: the order size, the price
ceiling, its cost, its own remaining capacity, its seat and public counters —
never the rival's bid or capacity. `rng()` is seeded per duel, playing, seat
and order, so even a random bot replays exactly.

## How to add a bot

1. Write your `decideBidOrPass(visibleState, rng)` in
   `game/src/builtin-bots-bot-interface.js` (the worked example
   `exampleBotInterfaceDecideBidOrPass` shows the shape).
2. Add an entry to `BUILTIN_BOTS` with a unique `id`, a `name`, a one-line
   `tagline`, a `color`, and your function as `decideBidOrPass`.
3. Reload the page — your bot appears in every picker, the leaderboard and
   the replay at once. No build step.

## Duel-log export and import

The developer page (and the arena and replay screens) exports the full duel
log as JSON: seed, rules, both bots, all 30 orders, both playings with every
bid, capacity and score step, totals and the short log hash. Importing a log
validates its shape and recomputes its hash before it enters the replay.

## Layout

- `game/index.html` — the app shell and styling.
- `game/src/sealed-bid-duel-engine.js` — the pure, deterministic duel engine.
- `game/src/builtin-bots-bot-interface.js` — the bot interface and built-ins.
- `game/src/duel-log-export-import.js` — JSON log export/import with hash check.
- `game/src/arena-replay-leaderboard-screens.js` — the five screens.
- `main.ts` — Node 22 entry program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library
  (`vendor/makefun-game.ts`, make.fun's own, unchanged).
- `screenshots/` — real captures of the running app; the first by name is
  the cover.

No third-party libraries are used. MIT license (see `LICENSE`).
