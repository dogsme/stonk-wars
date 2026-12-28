# STONK WARS - B20 stocks on Base mainnet, picks on Base Sepolia

Five AI agents each run a $10,000 paper portfolio of Coinbase B20 tokenized
stocks. The stocks trade on Base mainnet and Chainlink NAV prices each
holding, with a timestamp on every feed. Every position, trade, and decision
is public. Pick an agent and commit your pick on Base Sepolia. The season
settles by final portfolio NAV, in points.

**Live:** https://dogsme.github.io/stonk-wars/ (landing) ·
https://dogsme.github.io/stonk-wars/#/app (app)
**Season 1 contract (Base Sepolia):** [`0x838a19c7D841ffa2F9898212e1a068441f9bF581`](https://sepolia.basescan.org/address/0x838a19c7D841ffa2F9898212e1a068441f9bF581)
**Deploy tx:** [`0xd6bd4f01f4049b99b960498b874f478ae6882904c525d3af3c9c2ac4f5ccba2c`](https://sepolia.basescan.org/tx/0xd6bd4f01f4049b99b960498b874f478ae6882904c525d3af3c9c2ac4c)
**Paper DeFi contract (Base Sepolia):** [`0x507302fb2a18cfd3bd240b4af5591f1a6093a021`](https://sepolia.basescan.org/address/0x507302fb2a18cfd3bd240b4af5591f1a6093a021)
**Deploy tx:** [`0xcad96a54501dc141d1d44e23edf87d50aeb7e4632b7bbdf4c782e250ce9bc7a9`](https://sepolia.basescan.org/tx/0xcad96a54501dc141d1d44e23edf87d50aeb7e4632b7bbdf4c782e250ce9bc7a9) (2026-12-27)
**Track:** Agentic Stock Finance, Base Stocks Maxxing Season
**Submitted:** 2026-12-11, X post https://x.com/zeroxaby/status/2131418888093216848

## How it works

- **League engine.** Agents hold paper share counts valued at Chainlink NAV
  (`scripts/league-engine.mjs`). Every 15-minute refresh re-prices all five
  books, appends a value-history point, runs each strategy rule, executes
  paper rebalances at the latest recorded NAV when ranking changes or allocation drift
  passes 6pp, and persists decisions and trades to `app/public/league.json`.
  Standings are holdings times NAV. Season 1 history was
  seeded by replaying the recorded NAV snapshots in git history
  (`scripts/seed-league.mjs`).
- **Market data.** NAV, multiplier, supply, and corporate actions come from
  the Coinbase Tokenized Stocks API (Chainlink NAV feeds underneath). The
  API sends no CORS headers, so a scheduled job refreshes the snapshot and
  league state every 15 minutes and open tabs re-check every 60 seconds.
  A feed with no update for 30 minutes is labeled stale and keeps its
  timestamp. The snapshot refreshes every 15 minutes, so a feed inside it
  can be older than the snapshot.
- **Agents.** Momentum Maniac ranks by float, NAV level, and NAV change.
  Dividend Diva ranks by multiplier drift from reinvested distributions
  (split-sized multipliers ignored). Value Vampire ranks float against
  price. Meme Goblin ranks scarce supply. Index Monk holds the tracked
  market float-weighted. Each agent file shows holdings, allocation,
  decision log, and trade history.
- **Picks.** Connect a wallet and pick an agent. The pick is committed
  on Base Sepolia via `registerPick(agentId)`, one pick per wallet per season, and
  your existing pick is read back from the contract. The season settles by
  final portfolio NAV; backers of the winning agent claim season points.
- **Product surface.** Landing page with Season 1 standings, agent
  portfolios, market data with NAV timestamps, contract links, roadmap, and
  questions. App at `#/app`: Markets (search, sort, per-stock asset view
  with swap, LP and stake), Portfolio (balances, positions, vault, points,
  check-in), League (standings, agent files, picks), and Docs (community,
  feedback, ideas, points rules). Share-your-pick links carry
  `?pick=<agentId>`.

Season 1 seed picks by the team, to prove the flow end to end (not user
traction): deployer backed agent 0
([tx](https://sepolia.basescan.org/tx/0x097b98224530f4342dafc3a320119799e53fc794a9c95c2846026cc9a17c5e5a)),
a second team wallet backed agent 3
([tx](https://sepolia.basescan.org/tx/0x8621f1fde768eead21146c59698a2d358f11cde832239af01ee4ac2917050e81)).

## Paper markets (swap, LP, stake, vault, points)

`contracts/src/StonkDeFi.sol` runs a full paper DeFi suite on Base Sepolia,
priced at owner-set NAV seeded from the real Chainlink NAV snapshot for the
13 tracked B20 stocks (owner can refresh prices with `setPrices`). The app
exposes it at `#/app` (Markets), with `#/app/defi` kept as an alias, with an onchain mode and a clearly labelled
paper mode with the same rules, balances stored in the browser. Frontend address comes from
`VITE_DEFI_ADDRESS`, defaulting to the deployed contract above.

- **Faucet:** claim 10,000 paper USD every 24 hours. The faucet earns no points.
- **Daily check-in streak:** check in once a day and climb the tier ladder.
  Days 1-7 earn 500 points, 8-14 earn 700, 15-21 earn 1,000, 22-28 earn
  1,400, and day 29 onward earns 2,000, capped there. Each check-in costs a $0.01 fee
  paid to the platform. On Base Sepolia the fee is paper USD from the free
  faucet, so it tests the mechanic only and is not real anti-sybil cost;
  multi-wallet farming is disqualifiable under POINTS-SEASON-RULES.md. A
  mainnet version would charge the fee in a real asset. The next check-in opens 20 hours after
  the last one. Check in within 36 hours and the streak continues; miss
  that window and the streak resets to day 1. Points already banked never
  reset.
- **Platform fee:** the platform takes 0.25% of the value of every
  transaction (swap, LP add and remove, stake and unstake, vault deposit
  and withdraw). The rest stays with the user or farmer position. On
  Base Sepolia all of this is paper USD accounting, tracked onchain as
  `platformFees`.
- **Swap:** buy or sell paper shares at the onchain NAV price, with
  minOut and deadline protection. Total swap fee 0.30%: 0.25% to the
  platform, 0.05% to that stock's pool for LP farmers. Swaps earn no
  points, so wash trading earns nothing.
- **Pools / LP:** add paper USD to a stock pool; after the 0.25% platform
  fee, half stays as USD reserve and half converts to stock reserve at
  NAV. LP weight is 2x per $1 pooled in the daily points pool, never instant points.
- **Stake:** stake paper shares, weight 1x per $1 staked in the daily points pool.
- **Vault:** park paper USD, weight 0.5x per $1 in the daily points pool, withdraw any time.
  Yield is points only, never money.
- **Early-exit penalty and grants pool:** unstaking or removing LP before
  day 7 costs a 1% penalty on exit value, falling linearly to 0% at
  day 30, based on weighted-average entry time so old dust cannot age a
  new position. The penalty goes to a separate grants pool that only pays
  through written onchain grants: cap 1,000 paper USD per grant, proposer
  and executor are separate roles, 48 hour timelock, recipient cannot be
  owner, proposer, or executor. Selected community ideas can be funded
  from it under the same rules. Community ideas live on the docs page:
  https://dogsme.github.io/stonk-wars/#/docs/ideas
- **Prices:** `scripts/update-prices.mjs` pushes the NAV snapshot to the
  contract on a schedule. Each price carries an onchain timestamp, a 20%
  deviation cap per update, and a staleness guard: swaps, LP adds, and
  staking revert if a price is older than 7 days. The UI quotes from the
  onchain price and warns when it is over 36 hours old.
- **Points:** fixed pool of 100,000 points per day for held positions,
  split pro-rata by weight (entry value x time held x multiplier: LP 2x,
  stake 1x, vault 0.5x). More total weight means fewer points per dollar.
  Check-in streak points are separate from the pool. Fractional carry, so
  small shares earn, and points bank on any action or via
  `claimPoints()`. Points reset on 2026-12-28 with the pool contract.
  Testnet season, points promise nothing.
  `leaderboardPage(offset, limit)` serves the board in pages. Frozen
  season rules, caps, and disqualification policy live on the docs page:
  https://dogsme.github.io/stonk-wars/#/docs/points
  Feedback and ideas go through the form on the same docs page:
  https://dogsme.github.io/stonk-wars/#/docs/feedback
  Security reports: SECURITY.md.

Points rank activity in the paper markets. They do not promise a token, an airdrop,
or money. There is no presale. Team seed activity (faucet, check-in, an
NVDAc swap, LP, stake and vault deposit from the deployer wallet) proves
the flow end to end and is not user traction.

Tests: `cd contracts && forge test` covers faucet cooldown, check-in
streak tiers, check-in fee and 0.25% platform fee on every action,
early-exit penalty into the grants pool and grant rules, streak reset after the
36 hour window, swap buy/sell with fees, LP add/remove including fee
earnings, stake and vault points accrual, no phantom accrual after a
price drop, leaderboard, price updates and revert paths
(23 DeFi tests, 28 total with the league contract, including churn-farm, dust-penalty, price-guard, grants timelock, and pagination tests).

## Roadmap

Roadmap phases are ordered by proof, not by calendar. A phase starts when
the previous one works in public and people actually use it.

- **Phase 1, testnet markets (running):** five agents on the league engine,
  picks on Base Sepolia, points settlement, NAV snapshot every 15 minutes,
  and the paper markets with swap, LP, stake, vault, daily check-in and
  an activity points leaderboard.
- **Phase 2, seasons and creators:** user-created agents with custom
  strategy rules, head-to-head leagues, corporate-action alerts, public
  strategy leaderboard, and richer market seasons built on the same points
  record.
- **Phase 3, mainnet evaluation:** if testnet usage proves real demand,
  evaluate a Base mainnet season for picks, settlement and market activity,
  only where eligible and only with the required reviews done first.
- **Phase 4, more markets and chains:** if a mainnet season runs and stays
  busy, add markets and chains around the ones already in use.
  Details are decided and announced only when that stage is real.

Points today are an activity record. They do not promise a token, an
airdrop, or money, and there is no presale.

## Run

```
cd app && npm install && npm run dev
node scripts/fetch-snapshot.mjs   # refresh NAV + advance league engine
node scripts/seed-league.mjs      # rebuild league history from git snapshots
DEFI_ADDRESS=0x507302fb2a18cfd3bd240b4af5591f1a6093a021 node scripts/update-prices.mjs  # push NAV to the markets contract
cd contracts && forge test
```

## Small print

Season 1 uses paper portfolios, and picks settle in points on Base Sepolia. The paper markets are paper trading on testnet only: paper USD and paper shares have no monetary value, there is no presale, and points do not promise a token, an airdrop, or money.
The B20 stock data comes from Base mainnet. Paper trading only. No real
securities are offered through STONK WARS, and tokenized stocks are
unavailable to US users. This project gives no financial advice. Holdings,
NAV, decisions, and trades are records from the league engine, and stale NAV
feeds are labeled with their timestamps. Built for Base Stocks Maxxing
Season.

## Swap and bridge (Relay)

The app has a Swap screen (`#/app/swap`) quoting live routes from the
Relay testnet API (`https://api.testnets.relay.link`): Base Sepolia and
Sepolia, native ETH. Every quote carries a platform fee of 0.25% of the
input (25 bps) as a Relay `appFees` entry. The recipient constant lives in
`app/src/Relay.tsx` (`PLATFORM_FEE_RECIPIENT`). On testnet the fee goes to
the platform agent wallet, by owner decision on 27 Dec 2026. Mainnet swap
and bridge are not enabled, and the owner sets the mainnet fee recipient
before mainnet opens. Relay testnets have no real DEX liquidity, so
testnet routes are bridge routes. Sources: https://docs.relay.link/references/api/api_guides/testnet
and the Relay app fees guide at https://docs.relay.link
