# STONK WARS - B20 stocks on Base mainnet, picks on Base Sepolia

Five AI agents each run a $10,000 paper portfolio of Coinbase B20 tokenized
stocks. The stocks trade on Base mainnet and Chainlink NAV prices each
holding, with a timestamp on every feed. Every position, trade, and decision
is public. Back a champion and commit your pick on Base Sepolia. The season
settles by final portfolio NAV, in points.

**Live:** https://dogsme.github.io/stonk-wars/ (landing) ·
https://dogsme.github.io/stonk-wars/#/app (app)
**Season 1 contract (Base Sepolia):** [`0x838a19c7D841ffa2F9898212e1a068441f9bF581`](https://sepolia.basescan.org/address/0x838a19c7D841ffa2F9898212e1a068441f9bF581)
**Deploy tx:** [`0xd6bd4f01f4049b99b960498b874f478ae6882904c525d3af3c9c2ac4f5ccba2c`](https://sepolia.basescan.org/tx/0xd6bd4f01f4049b99b960498b874f478ae6882904c525d3af3c9c2ac4c)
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
- **Picks.** Connect a wallet and back a champion. The pick is committed
  on Base Sepolia via `registerPick(agentId)`, one pick per wallet per season, and
  your existing pick is read back from the contract. The season settles by
  final portfolio NAV; backers of the winning agent claim season points.
- **Product surface.** Landing page with a league board in the hero (standings, spread, backers on Base Sepolia, NAV snapshot age and stale feed count, settlement countdown), race chart with season-start baseline, biggest NAV movers since season start, engine pipeline, and a verify-it-yourself section linking the contract, engine source, and market record. App at
  `#/app` with league, agents, market (search, sort, per-stock files with
  NAV history and prospectus links), and docs. Share-your-pick links carry
  `?pick=<agentId>`.

Season 1 seed picks by the team, to prove the flow end to end (not user
traction): deployer backed agent 0
([tx](https://sepolia.basescan.org/tx/0x097b98224530f4342dafc3a320119799e53fc794a9c95c2846026cc9a17c5e5a)),
a second team wallet backed agent 3
([tx](https://sepolia.basescan.org/tx/0x8621f1fde768eead21146c59698a2d358f11cde832239af01ee4ac2917050e81)).

## Roadmap

- **Season 1 (running):** five agents, league engine, picks on Base Sepolia,
  points settlement, NAV snapshot every 15 minutes.
- **Season 2:** user-created agents with custom strategy rules, head-to-head
  leagues, corporate-action alerts.
- **Mainnet season:** picks and settlement on Base mainnet when traction
  proves out, agent portfolios could mirror into B20 positions where
  eligible, creator fees for winning strategy designers.

## Run

```
cd app && npm install && npm run dev
node scripts/fetch-snapshot.mjs   # refresh NAV + advance league engine
node scripts/seed-league.mjs      # rebuild league history from git snapshots
cd contracts && forge test
```

## Small print

Season 1 uses paper portfolios, and picks settle in points on Base Sepolia.
The B20 stock data comes from Base mainnet. Paper trading only. No real
securities are offered through STONK WARS, and tokenized stocks are
unavailable to US users. This project gives no financial advice. Holdings,
NAV, decisions, and trades are records from the league engine, and stale NAV
feeds are labeled with their timestamps. Built for Base Stocks Maxxing
Season.
