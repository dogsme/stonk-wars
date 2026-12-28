# STONK WARS points season rules (testnet)


Canonical copy lives on the site docs page: https://dogsme.github.io/stonk-wars/#/docs/points
These rules govern the paper markets on Base Sepolia. They are frozen for
this testnet season. Changes apply to a later season only, announced before
it starts, never retroactively.

Points reset on 2026-12-28 with a new markets contract
(0x507302fb2a18cfd3bd240b4af5591f1a6093a021 on Base Sepolia). Held
positions now split a fixed daily pool instead of minting points per
dollar, and old leaderboard numbers do not carry over. This is a testnet
season and points promise nothing.

## What points are

Points rank activity in the arena. They have no monetary value, are not
transferable, and do not promise a token, an airdrop, money, or any future
benefit. There is no presale. Paper USD and paper shares have no value.
This is not an offer of securities and not access to real B20 stocks.
Tokenized stocks are unavailable to US users; any future mainnet season
would have separate eligibility.

## Season

- One season runs 30 days from the contract deployment
  (`seasonStart` onchain, `seasonEndsAt` = start + 30 days).
- The league (agent picks) and the arena (DeFi activity) are two separate
  points records in this season. They are not merged and neither converts
  into the other.
- If the contract is replaced, market points do not carry over
  automatically. Any migration would be announced before the new season.

## How points are earned (final table)

- Daily check-in streak: days 1-7 earn 500, 8-14 earn 700, 15-21 earn
  1,000, 22-28 earn 1,400, day 29 onward earns 2,000, capped there. Check-in fee is
  $0.01 paper USD to the platform. Next check-in opens 20 hours after the
  last; check in within 36 hours to keep the streak, miss it and the
  streak resets to day 1. Banked points never reset.
- Held positions split a fixed pool of 100,000 points per day, pro-rata
  by weight. Weight is position value at entry, times time held, times
  multiplier: LP 2x, staked shares 1x, vault 0.5x. More total weight in
  the markets means fewer points per dollar. A large deposit still earns
  a large share, at the same per-dollar rate as a small one. Price moves
  after entry do not change weight. Small positions earn their share,
  fractions carry instead of rounding away. Check-in streak points are
  separate and do not draw from the daily pool. Pool points that would
  emit while nobody holds a position are not banked for later.
- Swaps earn no points. Adding LP earns no instant points. The faucet
  earns no points. Churn and wash trading earn nothing by design.

## Fees and penalty

- Platform fee 0.25% of every transaction value (swap, LP add/remove,
  stake/unstake, vault deposit/withdraw). The rest stays with the user or
  farmer position. Swap total fee 0.30%: 0.25% platform, 0.05% to that
  stock pool for LP farmers.
- Early-exit penalty: unstake or remove LP before day 7 costs 1% of exit
  value, falling linearly to 0% at day 30, based on the weighted-average
  entry time of the position. Penalty goes to the grants pool, never to
  the platform.
- Grants pool pays only through written onchain grants: cap 1,000 paper
  USD per grant, proposer and executor are separate roles, 48 hour
  timelock before execution, recipient cannot be owner, proposer, or
  executor. Selected community ideas can be funded
  this way under the same rules.

## Anti-sybil and disqualification

- On testnet the check-in fee is paper USD from the free faucet. It tests
  the mechanic; it is not real anti-sybil cost. Real cost starts only if a
  mainnet fee is charged in a real asset.
- One person, one wallet for points purposes. Multi-wallet farming,
  wash trading, automated churn, and exploiting bugs for points are
  disqualifiable: points can be removed from season standings and the
  wallet excluded, with the reason published.
- Team seed wallets are labelled as seed and excluded from any traction
  claim. Simulation mode activity never counts.

## Prices

Arena prices are owner-updated from the same Chainlink NAV snapshot the
site publishes, with an onchain timestamp per stock, a 20% deviation cap
per update, and a staleness guard: swaps, LP adds, and staking revert if
the price is older than 7 days. NAV is a reference price, not an
execution price on any real market. Feeds go stale outside market hours.

## Feedback and appeals

Ideas, bug reports, and appeals go through the feedback form on the
docs page of the site: https://dogsme.github.io/stonk-wars/#/docs/feedback
Security reports: see SECURITY.md.
