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
- [x] Contract on Base Sepolia, address + tx in README/app
- [ ] Public GitHub repo, README complete
- [ ] Demo video 60-90s plays
- [ ] X post draft approved by user, tags @buildonbase
- [ ] Form answers drafted; submit only after user approval
- [ ] Paper-trading + non-US disclaimer visible

## Status 2026-12-11 22:45 WIB
- Live: https://dogsme.github.io/stonk-wars/ (GitHub Pages; Vercel connector not connected, connect_url needed for Vercel route with live /api proxy)
- Repo: https://github.com/dogsme/stonk-wars
- Contract tests 5/5 pass. DEPLOYED 2026-12-11 22:46 WIB: StonkWars at 0x838a19c7D841ffa2F9898212e1a068441f9bF581 on Base Sepolia, deploy tx 0xd6bd4f01f4049b99b960498b874f478ae6882904c525d3af3c9c2ac4f5ccba2c, deployer 0x3eb215b94134F186F878F42B42263de862AE3b46 (user funded 0.01 Sepolia ETH; the earlier 0x8505...1312 wallet key was lost, its 0.01 testnet ETH stranded). Two team demo picks seeded: agent 0 tx 0x097b98224530f4342dafc3a320119799e53fc794a9c95c2846026cc9a17c5e5a, agent 3 tx 0x8621f1fde768eead21146c59698a2d358f11cde832239af01ee4ac2917050e81, backerCounts(1)=[1,0,0,1,0]. App rebuilt with VITE_CONTRACT_ADDRESS, redeployed to GitHub Pages, contract verified in live bundle.
- Data: 13 names carry NAV right now; snapshot baked with timestamp, stale badges on. Refresh snapshot Sat evening before submit.
- Demo video not yet rendered; storyboard in SUBMISSION.md.
