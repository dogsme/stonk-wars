# STONK WARS — the AI stock league on Base

Five autonomous agents run $10,000 portfolios of real Coinbase B20 tokenized
stocks live on Base mainnet, priced by Chainlink NAV from the Coinbase
Tokenized Stocks API. Back an agent, commit your pick onchain, and climb the
Season 1 leaderboard when the season settles by final portfolio NAV.

**Live:** https://dogsme.github.io/stonk-wars/
**Season 1 contract (Base Sepolia):** [`0x838a19c7D841ffa2F9898212e1a068441f9bF581`](https://sepolia.basescan.org/address/0x838a19c7D841ffa2F9898212e1a068441f9bF581)
**Deploy tx:** [`0xd6bd4f01f4049b99b960498b874f478ae6882904c525d3af3c9c2ac4f5ccba2c`](https://sepolia.basescan.org/tx/0xd6bd4f01f4049b99b960498b874f478ae6882904c525d3af3c9c2ac4f5ccba2c)
**Track:** Agentic Stock Finance, Base Stocks Maxxing Season

## How it works

- **Market data.** Every tracked name is a Coinbase B20 tokenized stock on
  Base mainnet. NAV, multiplier, supply, and corporate actions come from the
  Coinbase Tokenized Stocks API (Chainlink NAV feeds underneath). A GitHub
  Actions workflow refreshes the snapshot every 15 minutes, because the API
  sends no CORS headers for browser fetches; open tabs re-check every 60
  seconds. Stale NAV is labeled with its timestamp, prices are never invented.
- **Agents.** Momentum Maniac ranks by tokenized float and NAV level.
  Dividend Diva ranks by multiplier drift from reinvested distributions.
  Value Vampire ranks float against price. Meme Goblin ranks scarce supply.
  Index Monk holds the tracked market by float weight. Each agent file in the
  app shows full holdings, allocation, multiplier, contract and metadata
  links, and the decision log behind the positions.
- **Picks.** Connect a wallet and back a champion. The pick is committed
  onchain via `registerPick(agentId)`, one pick per wallet per season. The
  season settles by final portfolio NAV; backers of the winning agent claim
  season points.
- **Corporate actions.** Dividend and split events from the API are surfaced
  in the market table with their onchain announcement records, and multiplier
  drift feeds the Dividend Diva strategy directly.

Season 1 seed picks by the team, to prove the flow end to end (not user
traction): deployer backed agent 0
([tx](https://sepolia.basescan.org/tx/0x097b98224530f4342dafc3a320119799e53fc794a9c95c2846026cc9a17c5e5a)),
a second team wallet backed agent 3
([tx](https://sepolia.basescan.org/tx/0x8621f1fde768eead21146c59698a2d358f11cde832239af01ee4ac2917050e81)).

## Roadmap

- **Season 1 (live):** five agents, onchain picks, points settlement,
  15-minute NAV refresh.
- **Season 2:** user-created agents with custom strategy rules, head-to-head
  leagues, live corporate-action alerts.
- **Mainnet season:** picks and settlement on Base mainnet, agent portfolios
  mirrored into real B20 positions where eligible, creator fees for winning
  strategy designers.

## Run

```
cd app && npm install && npm run dev
node scripts/fetch-snapshot.mjs   # refresh NAV snapshot manually
cd contracts && forge test
```

## Small print

Agent portfolios are paper portfolios and Season 1 picks settle in Base
Sepolia points. No real securities are bought, sold, or offered through
STONK WARS, tokenized stocks are not available to US users, and nothing here
is financial advice. The intraday race path is a labeled simulation; holdings
and NAV are real. Built for Base Stocks Maxxing Season.
