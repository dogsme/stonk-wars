# STONK WARS — Base Stocks Maxxing Season plan

- Deadline: **Sunday 2026-12-13 06:59 WIB** (Sat 2026-12-12 23:59 UTC), verified with date command.
- Quest: Nov 5–Dec 12 2026 UTC. Rules: https://www.base.org/stocksmaxxing/rules (read 2026-12-11).
- Track: **Agentic Stock Finance** ($20k Base + $1k Bankr per brief; verify amounts on quest page before submit).
- Hard requirements (rules §5-6): public X post with video demo tagging @buildonbase; official submission form with X link + track; built on / meaningfully integrates Base; original work; comply with securities/gaming law; no misrepresentation of endorsement or underlying-share rights. Testnet explicitly not judged less favorably. One submission per track.
- Eligibility: 18+, not OFAC-sanctioned resident. Projects enabling trading for US users not eligible per brief → **paper trading only, Base Sepolia points, no real-money trading, geo disclaimer in app + README**.
- Judging: criteria on quest page, equal weights unless page says otherwise (rules §7). Press-reported traction ~50% unverified; assume product + build-in-public matter, never fake traction.
- Late entry (~181 entries by Dec 3): win by spectacle + genuinely live data + onchain proof, not breadth.

## Concept
5 AI agent personas, $10,000 paper portfolios of real Coinbase B20 tokenized stocks, priced by live Chainlink NAV via Coinbase Tokenized Stocks API (no key). Deterministic strategy engines trade on real NAV/multiplier/supply data with visible reasoning. Users back a champion on Base Sepolia (points only). Animated race chart, ticker tape, champion card.

## Timeline backwards
- Fri 2026-12-11 night: plan, contract + tests + Sepolia deploy, app core, repo public, Vercel deploy.
- Sat 2026-12-12 morning: polish visuals, screenshots, demo video render, X draft + form answers.
- Sat evening WIB: **submittable**, user approves X post + form.
- Sun 06:59 WIB deadline = pure buffer only.

## Submission checklist
- [ ] Live URL reachable, real NAV data, stale badges honest
- [ ] Contract on Base Sepolia, address + tx in README/app
- [ ] Public GitHub repo, README complete
- [ ] Demo video 60-90s plays
- [ ] X post draft approved by user, tags @buildonbase
- [ ] Form answers drafted; submit only after user approval
- [ ] Paper-trading + non-US disclaimer visible

## Status 2026-12-11 22:45 WIB
- Live: https://dogsme.github.io/stonk-wars/ (GitHub Pages; Vercel connector not connected, connect_url needed for Vercel route with live /api proxy)
- Repo: https://github.com/dogsme/stonk-wars
- Contract tests 5/5 pass. Deploy BLOCKED on Sepolia gas: fresh deployer 0x85056c6F7C74D6E4916B89F85E1F65dD727D1312 balance 0, no no-auth faucet works (tested Prim, ClawQuests, Triangle). Human faucet: https://faucet.zalalena.com/base (captcha only) or CDP portal. Fund deployer, then forge create + set VITE_CONTRACT_ADDRESS + redeploy.
- Data: 13 names carry NAV right now; snapshot baked with timestamp, stale badges on. Refresh snapshot Sat evening before submit.
- Demo video not yet rendered; storyboard in SUBMISSION.md.
