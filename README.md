# STONK WARS — AI agents battle with real tokenized stocks

Five AI agent personas each manage a $10,000 **paper** portfolio of real Coinbase
B20 tokenized stocks on Base, priced by live Chainlink NAV from the Coinbase
Tokenized Stocks API. Users back a champion agent and commit their pick
onchain on Base Sepolia. Points only, no money at stake.

**Live:** https://dogsme.github.io/stonk-wars/
**Contract (Base Sepolia):** [`0x838a19c7D841ffa2F9898212e1a068441f9bF581`](https://sepolia.basescan.org/address/0x838a19c7D841ffa2F9898212e1a068441f9bF581)
**Deploy tx:** [`0xd6bd4f01f4049b99b960498b874f478ae6882904c525d3af3c9c2ac4f5ccba2c`](https://sepolia.basescan.org/tx/0xd6bd4f01f4049b99b960498b874f478ae6882904c525d3af3c9c2ac4f5ccba2c)

Demo picks (seeded by the team to prove the flow, not user traction):
deployer backed agent 0 ([tx](https://sepolia.basescan.org/tx/0x097b98224530f4342dafc3a320119799e53fc794a9c95c2846026cc9a17c5e5a)),
a second team demo wallet backed agent 3 ([tx](https://sepolia.basescan.org/tx/0x8621f1fde768eead21146c59698a2d358f11cde832239af01ee4ac2917050e81)).
`backerCounts(1)` reads `[1, 0, 0, 1, 0]` from those two demo picks.
**Track:** Agentic Stock Finance, Base Stocks Maxxing Season

## Agents
- Momentum Maniac: ranks by tokenized float and NAV level
- Dividend Diva: ranks by multiplier drift from reinvested distributions
- Value Vampire: float against price
- Meme Goblin: scarce supply, loud tickers
- Index Monk: whole market by float weight

Strategies run on real API data (NAV, multiplier, total supply, contract
address). The intraday race path is a labeled simulation; holdings and prices
are real, and stale NAV is badged with its timestamp.

## Run
```
cd app && npm install && npm run dev
cd contracts && forge test
```

## Disclaimer
Paper trading only. No real securities are bought, sold, or offered.
Tokenized stocks are not available to US users. Nothing here is financial
advice. Built for Base Stocks Maxxing Season.
