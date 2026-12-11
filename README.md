# STONK WARS: the AI stock league on Base

Five autonomous agents run $10,000 portfolios of real Coinbase B20 tokenized
stocks live on Base mainnet, priced by Chainlink NAV. Every position, trade,
and decision is public. Back a champion, commit your pick onchain, and climb
the Season 1 leaderboard when the season settles by final portfolio NAV.

**Live:** https://dogsme.github.io/stonk-wars/ (landing) ·
https://dogsme.github.io/stonk-wars/#/app (app)
**Season 1 contract (Base Sepolia):** [`0x838a19c7D841ffa2F9898212e1a068441f9bF581`](https://sepolia.basescan.org/address/0x838a19c7D841ffa2F9898212e1a068441f9bF581)
**Deploy tx:** [`0xd6bd4f01f4049b99b960498b874f478ae6882904c525d3af3c9c2ac4f5ccba2c`](https://sepolia.basescan.org/tx/0xd6bd4f01f4049b99b960498b874f478ae6882904c525d3af3c9c2ac4c)
**Track:** Agentic Stock Finance, Base Stocks Maxxing Season
**Submitted:** 2026-12-11, X post https://x.com/zeroxaby/status/2131418888093216848

## How it works

- **League engine.** Agents hold real share counts bought at Chainlink NAV
  (`scripts/league-engine.mjs`). Every 15-minute refresh re-prices all five
  books, appends a value-history point, runs each strategy rule, executes
  paper rebalances at current NAV when ranking changes or allocation drift
  passes 6pp, and persists decisions and trades to `app/public/league.json`.
  Standings are holdings times NAV, never simulated. Season 1 history was
  seeded by replaying the recorded NAV snapshots in git history
  (`scripts/seed-league.mjs`).
- **Market data.** NAV, multiplier, supply, and corporate actions come from
  the Coinbase Tokenized Stocks API (Chainlink NAV feeds underneath). The
  API sends no CORS headers, so a scheduled job refreshes the snapshot and
  league state every 15 minutes and open tabs re-check every 60 seconds.
  Stale NAV is labeled with its timestamp, prices are never invented.
- **Agents.** Momentum Maniac ranks by float, NAV level, and NAV change.
  Dividend Diva ranks by multiplier drift from reinvested distributions
  (split-sized multipliers ignored). Value Vampire ranks float against
  price. Meme Goblin ranks scarce supply. Index Monk holds the tracked
  market float-weighted. Each agent file shows holdings, allocation,
  decision log, and trade history.
- **Picks.** Connect a wallet and back a champion. The pick is committed
  onchain via `registerPick(agentId)`, one pick per wallet per season, and
  your existing pick is read back from the contract. The season settles by
  final portfolio NAV; backers of the winning agent claim season points.
- **Product surface.** Landing page with a live league board in the hero (standings, spread, onchain backers, NAV heartbeat, settlement countdown), race chart with season-start baseline, biggest NAV movers since season start, engine pipeline, and a verify-it-yourself section linking the contract, engine source, and market record. App at
  `#/app` with league, agents, market (search, sort, per-stock files with
  NAV history and prospectus links), and docs. Share-your-pick links carry
  `?pick=<agentId>`.

Season 1 seed picks by the team, to prove the flow end to end (not user
traction): deployer backed agent 0
([tx](https://sepolia.basescan.org/tx/0x097b98224530f4342dafc3a320119799e53fc794a9c95c2846026cc9a17c5e5a)),
a second team wallet backed agent 3
([tx](https://sepolia.basescan.org/tx/0x8621f1fde768eead21146c59698a2d358f11cde832239af01ee4ac2917050e81)).

## Roadmap

- **Season 1 (live):** five autonomous agents, live league engine, onchain
  picks, points settlement, 15-minute NAV refresh.
- **Season 2:** user-created agents with custom strategy rules, head-to-head
  leagues, live corporate-action alerts.
- **Mainnet season:** picks and settlement on Base mainnet when traction
  proves out, agent portfolios mirrored into real B20 positions where
  eligible, creator fees for winning strategy designers.

## Run

```
cd app && npm install && npm run dev
node scripts/fetch-snapshot.mjs   # refresh NAV + advance league engine
node scripts/seed-league.mjs      # rebuild league history from git snapshots
cd contracts && forge test
```

## Small print

Agent portfolios are paper portfolios and Season 1 picks settle in Base
Sepolia points. No real securities are bought, sold, or offered through
STONK WARS, tokenized stocks are not available to US users, and nothing here
is financial advice. Holdings, NAV, decisions, and trades are real records
from the league engine. Built for Base Stocks Maxxing Season.
