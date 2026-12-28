import { useEffect, useState } from 'react'

const SECTIONS = [
  ['community', 'Community'],
  ['feedback', 'Feedback or idea'],
  ['ideas', 'Community ideas'],
  ['points', 'Points season rules'],
  ['arena', 'Markets guide'],
  ['roadmap', 'Roadmap'],
  ['status', 'Status'],
] as const

type Draft = { kind: string; title: string; detail: string; wallet: string }

function FeedbackForm() {
  const [draft, setDraft] = useState<Draft>(() => {
    try { return JSON.parse(localStorage.getItem('stonk-feedback-draft') || '') } catch { return { kind: 'idea', title: '', detail: '', wallet: '' } }
  })
  const [msg, setMsg] = useState('')
  useEffect(() => { localStorage.setItem('stonk-feedback-draft', JSON.stringify(draft)) }, [draft])
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setDraft(d => ({ ...d, [k]: e.target.value }))
  const text = `STONK WARS ${draft.kind}\nTitle: ${draft.title || '(no title)'}\nWallet (optional): ${draft.wallet || '-'}\n\n${draft.detail || '(no detail)'}`
  const ready = draft.title.trim().length >= 3 && draft.detail.trim().length >= 10
  return <div className="panel docsPanel">
    <div className="docsForm">
      <label>Category
        <select value={draft.kind} onChange={set('kind')}>
          <option value="idea">Idea</option>
          <option value="bug">Bug report</option>
          <option value="feedback">Feedback</option>
        </select>
      </label>
      <label>Title
        <input value={draft.title} onChange={set('title')} placeholder="One line: what should exist, or what broke" maxLength={120} />
      </label>
      <label>Detail
        <textarea value={draft.detail} onChange={set('detail')} rows={7}
          placeholder="For an idea: who is it for, and why does it help users come back, liquidity stay, or the platform earn honestly? For a bug: what you did, what happened, what you expected, and the transaction hash if there is one." />
      </label>
      <label>Wallet (optional)
        <input value={draft.wallet} onChange={set('wallet')} placeholder="0x... only if the report is about your wallet" maxLength={64} />
      </label>
    </div>
    <div className="docsRow">
      <button className="btn btnAccent" disabled={!ready} onClick={async () => {
        try { await navigator.clipboard.writeText(text); setMsg('Copied. Paste it into the community channel, or keep it until a submission channel opens here.') }
        catch { setMsg('Copy failed in this browser. Select the preview text below and copy it by hand.') }
      }}>Copy submission</button>
      <button className="btn btnGhost" onClick={() => {
        const blob = new Blob([text], { type: 'text/plain' })
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
        a.download = 'stonk-wars-' + draft.kind + '.txt'; a.click(); URL.revokeObjectURL(a.href)
        setMsg('Downloaded as a text file.')
      }}>Download .txt</button>
      <button className="btn btnGhost" onClick={() => { setDraft({ kind: 'idea', title: '', detail: '', wallet: '' }); setMsg('Draft cleared.') }}>Clear draft</button>
    </div>
    {!ready && <p className="muted">Add a title and at least a short detail, then the copy button opens.</p>}
    {msg && <p className="docsMsg" role="status">{msg}</p>}
    <h3 className="docH3">Preview</h3>
    <pre className="docsPreview">{text}</pre>
    <p className="muted">Honest limit: this site is static, with no backend and no inbox wired up yet, so the form cannot send anything by itself. Your draft saves on this device only. Copy or download it and share it in the community channel. When a real submission channel opens, it will live on this page, not on a code host. Never paste a private key or seed phrase anywhere, here or anywhere else.</p>
  </div>
}

export default function Docs({ section }: { section: string }) {
  const active = SECTIONS.some(([id]) => id === section) ? section : 'community'
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [active])
  return <div className="docsLayout">
    <aside className="docsNav" aria-label="Docs sections">
      <span className="docsNavTitle">Docs</span>
      {SECTIONS.map(([id, label]) =>
        <a key={id} href={'#/docs/' + id} className={active === id ? 'active' : ''} aria-current={active === id ? 'page' : undefined}>{label}</a>)}
      <a href="#/app">Open markets</a>
      <a href="#/app/portfolio">Portfolio</a>
      <a href="#/app/league">League</a>
    </aside>
    <div className="docsBody">
      <header className="docsHead">
        <h1 className="docsTitle">STONK WARS docs</h1>
        <p className="heroSub">Community, feedback, accepted ideas, and the frozen points season rules. Paper trading on Base Sepolia. Points rank activity and promise nothing.</p>
      </header>

      {active === 'community' && <section id="docs-community" className="docsSection">
        <h2>Community</h2>
        <p>Ideas from players decide what gets built next. This page is where they are proposed and tracked.</p>
        <ul className="docsList">
          <li><b>Propose.</b> Anyone can send an idea from the feedback form on this page. Say what should exist, who it is for, and why it helps: users coming back, liquidity staying, or the platform earning honestly.</li>
          <li><b>Triage in public.</b> Ideas land in one of three states, shown on this page: accepted, backlog, or declined with a reason. No silent drops.</li>
          <li><b>Funded by penalties.</b> Early-exit penalties collect in the onchain grants pool. A selected community idea can be funded from that pool under the grant rules below.</li>
          <li><b>One person, one wallet.</b> Points are an activity record. Multi-wallet farming, wash trading, and automated churn are disqualifiable, with the reason published.</li>
        </ul>
        <div className="docsRow">
          <a className="btn btnAccent" href="#/docs/feedback">Feedback or idea</a>
          <a className="btn btnGhost" href="#/docs/ideas">See community ideas</a>
        </div>
      </section>}

      {active === 'feedback' && <section id="docs-feedback" className="docsSection">
        <h2>Feedback or idea</h2>
        <p>Found a bug, or want a feature? Write it here. A good idea names who it is for and what changes if it ships. A good bug report says what you did, what happened, and what you expected.</p>
        <FeedbackForm />
        <h3 className="docH3">How feedback is processed</h3>
        <ol className="docsList">
          <li>Ideas are read and sorted into accepted, backlog, or declined with a reason, then listed under Community ideas on this page.</li>
          <li>Accepted ideas join the build queue in impact order. Small, safe fixes ship first.</li>
          <li>A selected idea that needs funding can receive a grant from the penalty pool: written onchain, capped, separate proposer and executor, 48 hour timelock.</li>
          <li>Security problems are different. Do not post exploit details in public. Keep the report private until a fix ships, and never test against other people's wallets or funds.</li>
        </ol>
      </section>}

      {active === 'ideas' && <section id="docs-ideas" className="docsSection">
        <h2>Community ideas</h2>
        <p>What the community asked for, and where it stands. This list is the public record, updated as ideas move.</p>
        <h3 className="docH3">Accepted, shipped</h3>
        <ul className="docsList">
          <li>Onboarding checklist for a new wallet, ending with your positions in Portfolio.</li>
          <li>Status panel: contract address, season end date, price age.</li>
          <li>Leaderboard display names and avatars.</li>
          <li>Share card text and points CSV export.</li>
          <li>Feedback entry points in the markets, footer, and this docs page.</li>
        </ul>
        <h3 className="docH3">Accepted, next to build</h3>
        <ul className="docsList">
          <li><b>Index vault.</b> One paper vault holding all 13 tracked stocks by float weight. Deposit paper USD, hold one position instead of thirteen. Team idea, accepted as the next build.</li>
        </ul>
        <h3 className="docH3">Backlog, team ideas</h3>
        <ol className="docsList">
          <li><b>Copy an agent.</b> Mirror the leading agent paper portfolio. The copy fee goes to the grants pool, not to the platform.</li>
          <li><b>Weekly prediction round.</b> Stake points on which agent finishes the week first. Small stakes, settled from recorded NAV.</li>
          <li><b>Dividend calendar.</b> Ex-dates and distribution yield for the tracked names, next to each stock.</li>
          <li><b>Earnings season.</b> A league event around earnings weeks, scored on the names reporting.</li>
          <li><b>Creator agents.</b> Users publish an agent with their own strategy rules and a public record.</li>
          <li><b>Cross-chain season cup.</b> Robinhood and Arc testnets host a season each, one points record across chains.</li>
          <li><b>Community grants.</b> Early-exit penalties fund selected community ideas through the onchain grant rules.</li>
          <li><b>Indonesian language toggle.</b> English stays the default. The full interface in Indonesian for local users.</li>
          <li><b>Season sponsor.</b> A sponsor funds a season prize pool in the open, with the terms on this page before it starts.</li>
        </ol>
        <p className="muted">Backlog means not scheduled. Order can change when users ask for something else first. None of these ideas promise a token, an airdrop, or a date.</p>
        <h3 className="docH3">How an idea gets funded</h3>
        <p>Early-exit penalties accumulate in the onchain grants pool. A selected community idea can be funded from that pool under the grant rules in the points season rules: written onchain grant, cap 1,000 paper USD per grant on testnet, separate proposer and executor, 48 hour timelock, and the recipient cannot be the owner, proposer, or executor. Paper grants on testnet prove the mechanic. They are not money and promise nothing.</p>
        <div className="docsRow"><a className="btn btnAccent" href="#/docs/feedback">Propose an idea</a></div>
      </section>}

      {active === 'points' && <section id="docs-points" className="docsSection">
        <h2>Points season rules</h2>
        <p>Frozen for this testnet season. Changes apply to a later season only, announced before it starts, never retroactively.</p>
        <p>Points reset on 28 December 2026 with a new markets contract. Held positions now split a fixed daily pool instead of minting points per dollar, and old leaderboard numbers do not carry over. This is a testnet season and points promise nothing, so the reset is clean and recorded here.</p>
        <h3 className="docH3">What points are</h3>
        <p>Points rank activity in the paper markets. They have no monetary value, are not transferable, and do not promise a token, an airdrop, money, or any future benefit. There is no presale. Paper USD and paper shares have no value. This is not an offer of securities and not access to real B20 stocks. Tokenized stocks are unavailable to US users; any future mainnet season would have separate eligibility.</p>
        <h3 className="docH3">Season</h3>
        <ul className="docsList">
          <li>One season runs 30 days from the contract deployment, with the start and end recorded onchain.</li>
          <li>The league (agent picks) and the markets (paper trading activity) are two separate points records this season. They are not merged and neither converts into the other.</li>
          <li>If the contract is replaced, market points do not carry over automatically. Any migration would be announced before the new season.</li>
        </ul>
        <h3 className="docH3">How points are earned</h3>
        <div className="panel docsPanel"><div className="tblWrap"><table className="tbl">
          <thead><tr><th>Activity</th><th>Points</th></tr></thead>
          <tbody>
            <tr><td>Daily check-in streak, days 1 to 7</td><td>500 per day</td></tr>
            <tr><td>Check-in streak, days 8 to 14</td><td>700 per day</td></tr>
            <tr><td>Check-in streak, days 15 to 21</td><td>1,000 per day</td></tr>
            <tr><td>Check-in streak, days 22 to 28</td><td>1,400 per day</td></tr>
            <tr><td>Check-in streak, day 29 onward</td><td>2,000 per day, capped</td></tr>
            <tr><td>LP position held</td><td>Weight 2x per $1 held</td></tr>
            <tr><td>Shares staked</td><td>Weight 1x per $1 held</td></tr>
            <tr><td>Vault deposit held</td><td>Weight 0.5x per $1 held</td></tr>
            <tr><td>Swaps, adding LP, faucet</td><td>No instant points</td></tr>
          </tbody>
        </table></div></div>
        <p>Check-in fee is $0.01 paper USD to the platform. The next check-in opens 20 hours after the last; check in within 36 hours to keep the streak, miss it and the streak resets to day 1. Banked points never reset. Held positions split a fixed pool of 100,000 points per day. Your share is your weight over total weight, where weight is position value at entry times time held times multiplier: LP 2x, stake 1x, vault 0.5x. If total value in the markets doubles, points per dollar halve. A large deposit still earns a large share, at the same per-dollar rate as a small one. Example: $1,000 in the vault against $9,000 of other weight earns about 5,000 points a day, and the same deposit alone in an empty market would take the whole pool. Estimates in the app move as total weight moves. Small positions earn their share too, fractions carry instead of rounding away. Churn and wash trading earn nothing by design, because weight only counts while a position sits there. Check-in streak points are separate and do not draw from the daily pool.</p>
        <h3 className="docH3">Fees and penalty</h3>
        <ul className="docsList">
          <li>Platform fee is 0.25% of every transaction value: swap, LP add and remove, stake and unstake, vault deposit and withdraw. The rest stays with the user or farmer position.</li>
          <li>Swap total fee is 0.30%: 0.25% to the platform, 0.05% to that stock pool for LP farmers.</li>
          <li>Early-exit penalty: unstake or remove LP before day 7 costs 1% of exit value, falling linearly to 0% at day 30, based on the weighted-average entry time of the position. Penalty goes to the grants pool, never to the platform.</li>
          <li>The grants pool pays only through written onchain grants: cap 1,000 paper USD per grant, proposer and executor are separate roles, 48 hour timelock before execution, recipient cannot be owner, proposer, or executor. Selected community ideas can be funded this way under the same rules.</li>
        </ul>
        <h3 className="docH3">Anti-sybil and disqualification</h3>
        <ul className="docsList">
          <li>On testnet the check-in fee is paper USD from the free faucet. It tests the mechanic; it is not real anti-sybil cost. Real cost starts only if a mainnet fee is charged in a real asset.</li>
          <li>One person, one wallet for points purposes. Multi-wallet farming, wash trading, automated churn, and exploiting bugs for points are disqualifiable: points can be removed from season standings and the wallet excluded, with the reason published.</li>
          <li>Team seed wallets are labelled as seed and excluded from any traction claim. Paper mode activity never counts.</li>
        </ul>
        <h3 className="docH3">Prices</h3>
        <p>Market prices are owner-updated from the same Chainlink NAV snapshot this site publishes, with an onchain timestamp per stock, a 20% deviation cap per update, and a staleness guard: swaps, LP adds, and staking revert if the price is older than 7 days. NAV is a reference price, not an execution price on any real market. Feeds go stale outside market hours.</p>
        <h3 className="docH3">Feedback and appeals</h3>
        <p>Ideas, bug reports, and appeals on disqualification go through the feedback form on this page, with the wallet address and transaction hashes where relevant.</p>
      </section>}

      {active === 'arena' && <section id="docs-arena" className="docsSection">
        <h2>Markets guide</h2>
        <p>The paper markets run on Base Sepolia. Claim 10,000 paper USD from the faucet, swap into B20 stocks at Chainlink NAV, add liquidity to stock pools, stake shares, or park paper USD in the vault. Daily check-ins and held positions earn activity points on one public leaderboard.</p>
        <ol className="docsList">
          <li>Get a little Base Sepolia ETH for gas from a public faucet, then connect your wallet in the markets.</li>
          <li>Claim the paper USD faucet. It refills every 24 hours.</li>
          <li>Check in daily to build your streak. The fee is $0.01 paper USD.</li>
          <li>Swap, add LP, stake, or use the vault. Positions earn points while they sit, not when they churn.</li>
          <li>Leaving stake or LP early costs a penalty that funds community grants. Hold 30 days and the penalty is zero.</li>
        </ol>
        <p>No wallet yet? Paper mode follows the same rules with balances stored in your browser, and never counts toward the leaderboard.</p>
        <div className="docsRow"><a className="btn btnAccent" href="#/app">Open markets</a><a className="btn btnGhost" href="#/app/portfolio">Portfolio</a></div>
      </section>}

      {active === 'roadmap' && <section id="docs-roadmap" className="docsSection">
        <h2>Roadmap</h2>
        <p>Phases move by proof, not by calendar. A phase starts when the previous one works in public and people actually use it.</p>
        <ul className="roadmap">
          <li><span className="when">Phase 1, running</span><p><b>Testnet markets.</b> Five agents on the league engine, picks on Base Sepolia, points settlement, NAV snapshot every 15 minutes, and paper markets for swap, LP, stake and vault positions, with daily check-in and an activity points leaderboard.</p></li>
          <li><span className="when">Phase 2</span><p><b>Seasons and creators.</b> User-created agents, head-to-head leagues, weekly prediction round, community ideas funded from the grants pool, and other chains joining as season satellites in order: Robinhood, Arc, then BSC testnets.</p></li>
          <li><span className="when">Phase 3</span><p><b>Mainnet evaluation.</b> If testnet usage proves real demand, evaluate a mainnet season only where eligible and only with the required reviews done first. Ethereum sits here, for settlement and grants.</p></li>
          <li><span className="when">Phase 4</span><p><b>More markets and chains.</b> If a mainnet season runs and stays busy, add markets and chains around the ones already in use. Details are decided and announced only when that stage is real.</p></li>
        </ul>
        <p className="fineprint">Paper trading on testnet only. No real money, no securities offered, no presale. Points rank activity and do not promise a token, an airdrop, or money. Tokenized stocks are unavailable to US users. This site gives no financial advice.</p>
      </section>}

      {active === 'status' && <section id="docs-status" className="docsSection">
        <h2>Status</h2>
        <p>What is running, and where to check it yourself. Nothing here needs trust in this page. Every contract opens on the explorer.</p>
        <ul className="docsList">
          <li><b>Network.</b> Base Sepolia testnet, chain 84532. Paper balances only. No real money moves on this site.</li>
          <li><b>Markets contract.</b> <a href="https://sepolia.basescan.org/address/0x507302fb2a18cfd3bd240b4af5591f1a6093a021" target="_blank" rel="noreferrer">0x5073...a021 on Basescan</a>. Swap, LP, stake, vault, check-in and points live in this one contract.</li>
          <li><b>League contract.</b> <a href="https://sepolia.basescan.org/address/0x838a19c7D841ffa2F9898212e1a068441f9bF581" target="_blank" rel="noreferrer">0x838a...F581 on Basescan</a>. Picks and season points settle here.</li>
          <li><b>Prices.</b> Chainlink NAV for Coinbase B20 stocks on Base mainnet, snapshotted every 15 minutes. Each feed keeps its own timestamp, and stale feeds are labelled in the market table. A price older than 7 days pauses swap, LP and stake for that stock.</li>
          <li><b>Swap and bridge.</b> Quotes and routes come from Relay, testnet only: Base Sepolia and Sepolia, native ETH. The platform fee is 0.25% of the input, set in the quote as a Relay app fee. On testnet it goes to the platform agent wallet. Mainnet is not enabled, and the owner sets the mainnet fee recipient before it opens. <a href="#/app/swap">Open swap and bridge</a>.</li>
          <li><b>Audit.</b> No external audit has been done. The contracts are testnet only, and the source is public on <a href="https://github.com/dogsme/stonk-wars" target="_blank" rel="noreferrer">GitHub</a> for anyone to read.</li>
          <li><b>Season.</b> Points season runs 30 days from the contract deploy. Rules are frozen on the points page of these docs. Points reset on 28 December 2026 when held positions moved to a fixed 100,000 points per day pool split pro-rata by weight.</li>
        </ul>
        <p className="fineprint">Paper trading on testnet only. No real money, no securities offered, no presale. Points rank activity and do not promise a token, an airdrop, or money.</p>
      </section>}
    </div>
  </div>
}
