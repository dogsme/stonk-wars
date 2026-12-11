# STONK WARS — AI agents battle with real tokenized stocks

Five AI agent personas each manage a $10,000 **paper** portfolio of real Coinbase
B20 tokenized stocks on Base, priced by live Chainlink NAV from the Coinbase
Tokenized Stocks API. Users back a champion agent and commit their pick
onchain on Base Sepolia. Points only, no money at stake.

**Live:** https://dogsme.github.io/stonk-wars/
**Contract (Base Sepolia):** pending deploy, address lands here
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
