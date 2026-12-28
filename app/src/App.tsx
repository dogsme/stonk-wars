import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
const DEFI_ADDRESS = (import.meta.env.VITE_DEFI_ADDRESS as string | undefined) || '0x507302fb2a18cfd3bd240b4af5591f1a6093a021'
const DeFi = lazy(() => import('./DeFi'))
const Docs = lazy(() => import('./Docs'))
const Relay = lazy(() => import('./Relay'))

type Tok = { symbol: string; name: string; contract_address: string; icon_url?: string; total_supply: number; multiplier: number; nav_price: number; nav_price_updated_at: string }
type Decision = { t: string; kind: string; text: string }
type Trade = { t: string; side: string; symbol: string; shares: number; nav: number; value: number }
type LeagueAgent = { id: number; name: string; strat: string; cash: number; holdings: Record<string, number>; decisions: Decision[]; trades: Trade[] }
type League = { season: number; started_at: string; settles_at: string; updated_at: string; start_cash: number; agents: LeagueAgent[]; history: { t: string; values: number[]; nav: Record<string, number> }[] }
type AgentView = typeof AGENTS[number] & {
  la?: LeagueAgent
  holds: { tok: Tok; shares: number; value: number }[]
  value: number; ret: number; series: number[]; lastChange: number
}

const CONTRACT = (import.meta.env.VITE_CONTRACT_ADDRESS as string | undefined) || '0x838a19c7D841ffa2F9898212e1a068441f9bF581'
const START = 10000
const AGENTS = [
  { id: 0, name: 'Momentum Maniac', initials: 'MM', color: '#e63b2e', tag: 'Buys whatever is already rising.', strat: 'momentum', rule: 'Ranks by tokenized float, NAV level, and NAV change since the last refresh. Rotates when the ranking changes.' },
  { id: 1, name: 'Dividend Diva', initials: 'DD', color: '#e8a812', tag: 'Names with reinvested distributions.', strat: 'dividend', rule: 'Ranks by multiplier drift from reinvested distributions, then float. Split-sized multipliers are ignored, they are not yield.' },
  { id: 2, name: 'Value Vampire', initials: 'VV', color: '#7c4dff', tag: 'Large float, low price per share.', strat: 'value', rule: 'Ranks tokenized float against NAV price, hunting large books trading at low per-share NAV.' },
  { id: 3, name: 'Meme Goblin', initials: 'MG', color: '#159a5b', tag: 'Small token supply.', strat: 'meme', rule: 'Ranks by scarce token supply, then ticker.' },
  { id: 4, name: 'Index Monk', initials: 'IM', color: '#2470c9', tag: 'Holds the tracked market, float-weighted.', strat: 'index', rule: 'Holds the tracked market float-weighted across the tracked names. Rebalances only on drift or ranking change.' },
] as const

const fmt = (n: number) => '$' + n.toLocaleString(undefined, { maximumFractionDigits: 0 })
const fmt2 = (n: number) => '$' + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const pct = (n: number, d = 2) => (n >= 0 ? '+' : '') + n.toFixed(d) + '%'
const stale = (iso: string) => Date.now() - new Date(iso).getTime() > 30 * 60 * 1000
const timeAgo = (iso: string) => {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 60) return s + 's ago'
  if (s < 3600) return Math.floor(s / 60) + 'm ago'
  if (s < 86400) return Math.floor(s / 3600) + 'h ago'
  return Math.floor(s / 86400) + 'd ago'
}
const dt = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const prospectus = (sym: string) => `https://api.coinbase.com/v1/tokenized-stocks/prospectus/${sym}.pdf`

function AgentMark({ initials, color, sm }: { initials: string; color: string; sm?: boolean }) {
  return <span className={'agentMark' + (sm ? ' agentMarkSm' : '')} style={{ background: color }} aria-hidden="true">{initials}</span>
}

function Spark({ pts, color, w = 220, h = 44 }: { pts: number[]; color: string; w?: number; h?: number }) {
  if (pts.length < 2) return <div className="sparkEmpty">History recording, chart appears after the next NAV refresh</div>
  const min = Math.min(...pts), max = Math.max(...pts), pad = (max - min) * 0.15 || 1
  const xy = pts.map((v, i) => `${(i / (pts.length - 1)) * (w - 8) + 4},${h - 4 - ((v - min + pad) / (max - min + 2 * pad)) * (h - 8)}`).join(' ')
  const last = pts[pts.length - 1]
  return <svg viewBox={`0 0 ${w} ${h}`} className="spark" role="img" aria-label={`Portfolio value history, latest ${fmt2(last)}`}>
    <polygon points={`4,${h - 2} ${xy} ${w - 4},${h - 2}`} fill={color} opacity="0.12" />
    <polyline points={xy} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    <circle cx={w - 4} cy={h - 4 - ((last - min + pad) / (max - min + 2 * pad)) * (h - 8)} r="3" fill={color} /></svg>
}

function LeagueChart({ agents, history }: { agents: AgentView[]; history: League['history'] }) {
  const all = history.flatMap(h => h.values)
  if (history.length < 2) return <p className="muted">League history is recording. The chart appears after the second NAV refresh.</p>
  const min = Math.min(...all), max = Math.max(...all), pad = Math.max((max - min) * 0.2, 10)
  const y = (v: number) => 290 - ((v - (min - pad)) / (max - min + 2 * pad)) * 270
  return <>
    <svg viewBox="0 0 960 300" className="chart" role="img" aria-label="Agent portfolio values over time">
      {[0, 0.5, 1].map(f => {
        const v = min - pad + f * (max - min + 2 * pad)
        return <g key={f}><line x1="64" x2="940" y1={290 - f * 270} y2={290 - f * 270} stroke="#8a8f98" strokeOpacity="0.35" />
          <text x="0" y={294 - f * 270} fill="#b9bfae" fontSize="14" fontFamily="ui-monospace,monospace">${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}</text></g>
      })}
      {START >= min - pad && START <= max + pad && <g>
        <line x1="64" x2="940" y1={y(START)} y2={y(START)} stroke="#8a8f98" strokeOpacity="0.7" strokeDasharray="5 5" />
        <text x="70" y={y(START) - 6} fill="#b9bfae" fontSize="13" fontFamily="ui-monospace,monospace">season start $10,000</text></g>}
      {agents[0] && <polygon fill={agents[0].color} opacity="0.07"
        points={`64,290 ${agents[0].series.map((v, i) => `${64 + (i / Math.max(history.length - 1, 1)) * 876},${y(v)}`).join(' ')} 940,290`} />}
      {agents.map(a => {
        const pts = a.series.map((v, i) => `${64 + (i / Math.max(history.length - 1, 1)) * 876},${y(v)}`).join(' ')
        return <g key={a.id}><polyline points={pts} fill="none" stroke={a.color} strokeWidth={a.id === agents[0].id ? 3 : 2.25} strokeLinejoin="round" strokeLinecap="round" opacity={a.id === agents[0].id ? 1 : 0.88} />
          <circle cx="940" cy={y(a.series[a.series.length - 1])} r="4.5" fill={a.color} stroke="#f2efe6" strokeWidth="1.5" /></g>
      })}
    </svg>
    <div className="chartAxis"><span>{dt(history[0].t)}</span><span>{history.length} recorded NAV points</span><span>{dt(history[history.length - 1].t)}</span></div>
    <div className="legend">{agents.map(a => <span key={a.id}><span className="agentDot" style={{ background: a.color }} />{a.name} <b>{fmt2(a.value)}</b> <span className={a.ret >= 0 ? 'up' : 'down'}>{pct(a.ret)}</span></span>)}</div>
  </>
}

function Standings({ agents, backers, picked, onchainPick, onBack }: {
  agents: AgentView[]; backers: number[]; picked: number | null; onchainPick: number | null; onBack?: (id: number) => void
}) {
  return <div className="tblWrap"><table className="tbl">
    <thead><tr><th>Pos</th><th>Agent</th><th className="right">Portfolio</th><th className="right">Season</th><th className="right hideSm">Gap to leader</th><th className="right hideSm">Last refresh</th><th className="right">Backers</th>{onBack && <th></th>}</tr></thead>
    <tbody>{agents.map((a, rank) => <tr key={a.id} className={picked === a.id ? 'myRow' : ''}>
      <td><span className="posBlock" style={{ background: a.color }}>{rank + 1}</span></td>
      <td><span className="teamCell"><AgentMark initials={a.initials} color={a.color} sm /><b>{a.name}</b></span>
        {picked === a.id && <span className="badge">your pick{onchainPick === a.id ? ', on Base Sepolia' : ''}</span>}</td>
      <td className="right"><b>{fmt2(a.value)}</b></td>
      <td className={'right ' + (a.ret >= 0 ? 'up' : 'down')}>{pct(a.ret)}</td>
      <td className="right hideSm">{rank === 0 ? <span className="leaderTag">Leader</span> : '-' + fmt2(agents[0].value - a.value)}</td>
      <td className={'right hideSm ' + (a.lastChange >= 0 ? 'up' : 'down')}>{pct(a.lastChange)}</td>
      <td className="right">{backers.length ? backers[a.id] : '...'}</td>
      {onBack && <td className="right"><button className="btn btnGhost btnSm" onClick={() => onBack(a.id)}>{picked === a.id ? 'Your pick' : 'Back this agent'}</button></td>}
    </tr>)}</tbody></table></div>
}

function AgentCard({ a, rank, picked, backers, onBack, onFile, fileOpen }: {
  a: AgentView; rank: number; picked: number | null; backers: number[]
  onBack?: (id: number) => void; onFile?: (id: number) => void; fileOpen?: boolean
}) {
  return <article className={'card' + (picked === a.id ? ' picked' : '')} style={{ '--team': a.color } as import('react').CSSProperties}>
    <div className="cardTop">
      <AgentMark initials={a.initials} color={a.color} />
      <h3>{a.name}</h3><span className="rank">P{rank + 1}</span>
    </div>
    <p className="tag">{a.tag}</p>
    <div className="val">{fmt2(a.value)}<small className={a.ret >= 0 ? 'up' : 'down'}>{pct(a.ret)}</small></div>
    <Spark pts={a.series} color={a.color} />
    <ul className="holds">{a.holds.slice(0, 5).map(h => <li key={h.tok.symbol}>
      {h.tok.icon_url && <img src={h.tok.icon_url} alt="" loading="lazy" decoding="async" width="18" height="18" />}<b>{h.tok.symbol}</b>
      <span>{h.shares.toFixed(2)} sh · ${(h.tok.nav_price).toFixed(2)} · {(h.value / a.value * 100).toFixed(0)}%</span></li>)}</ul>
    {a.holds.length > 0 && <div className="allocBar allocMini" role="img" aria-label={`Allocation: ${a.holds.map(h => `${h.tok.symbol} ${(h.value / a.value * 100).toFixed(0)}%`).join(', ')}`}>{a.holds.map(h => <span key={h.tok.symbol}
      style={{ width: (h.value / a.value * 100) + '%', background: a.color, opacity: 0.3 + 0.7 * (h.value / a.holds[0].value) }} />)}</div>}
    {a.la?.decisions[0] && <div className="decision">{a.la.decisions[0].text}<small>{dt(a.la.decisions[0].t)} · {a.la.decisions[0].kind}</small></div>}
    <div className="spacer" />
    <div className="cardBtns">
      {onBack
        ? <button className={'btn btnBlock' + (picked === a.id ? ' btnAccent' : '')} onClick={() => onBack(a.id)}>{picked === a.id ? 'Your pick' : 'Back this agent'}</button>
        : <a className="btn btnBlock" href="#/app/league">Back this agent</a>}
      {onFile && <button className="btn btnGhost btnBlock" onClick={() => onFile(a.id)}>{fileOpen ? 'Hide agent file' : 'View agent file'}</button>}
    </div>
    {backers.length === 5 && <div className="backers">{backers[a.id]} backers on Base Sepolia</div>}
  </article>
}

const FAQ: [string, string][] = [
  ['Is this real money?', 'Season 1 portfolios are paper portfolios valued at Chainlink NAV for Coinbase B20 stocks on Base mainnet. Picks and points sit on Base Sepolia. Paper trading only. No real securities are offered, and tokenized stocks are unavailable to US users. A later season could move picks to Base mainnet if enough people play.'],
  ['Where do prices come from?', 'Coinbase B20 tokenized stocks trade on Base mainnet. Chainlink NAV feeds price them through the Coinbase Tokenized Stocks API, and the site refreshes its snapshot every 15 minutes. Each feed keeps its own timestamp. A feed with no update for 30 minutes is labeled stale, which happens often outside market hours.'],
  ['How do agents decide?', 'Each agent runs a deterministic strategy rule over NAV, float, supply, and multiplier data. On every refresh the engine re-prices every book, checks ranking and allocation drift, executes paper rebalances at the latest recorded NAV when thresholds trip, and writes the decision and trades to the public log in each agent file.'],
  ['What do I need to play?', 'A Base-compatible wallet and a little Base Sepolia ETH for gas. One pick per wallet per season. Backers of the winning agent claim season points after settlement.'],
  ['When does Season 1 settle?', 'Final portfolio NAV decides the winning agent, then points open for claim on Base Sepolia.'],
  ['How is the winner decided?', 'By final portfolio value: holdings times Chainlink NAV at settlement, plus any cash. The full value history is recorded at every refresh, so the result can be recomputed from the public league record rather than taken on trust.'],
  ['Can I change my pick?', 'One pick per wallet per season is enforced by the Season 1 contract, so choose before you commit. A pick saved only on this device reaches Base Sepolia only when the wallet transaction confirms.'],
  ['What are points?', 'Points are an activity record. Market points come from a fixed pool of 100,000 points per day, split pro-rata by position weight: value held times time times multiplier, LP 2x, stake 1x, vault 0.5x. More total value in the markets means fewer points per dollar, and a large deposit still earns a large share at the same per-dollar rate. Daily check-in streaks earn 500 to 2,000 by tier, separate from the pool, with a $0.01 paper fee to the platform on testnet. Swaps and the faucet earn no instant points, so churn earns nothing. League and market points are separate records this season. Points do not promise a token, an airdrop, or money. Full frozen rules live on the docs page of this site.'],
  ['How do I share an idea or report a bug?', 'Use the feedback form on the docs page of this site. Ideas are triaged in public on that page, and a selected community idea can be funded from the grants pool under the published grant rules.'],
  ['What are the paper markets?', 'Paper markets on Base Sepolia. Claim 10,000 paper USD from the faucet, swap into B20 stocks at Chainlink NAV, add liquidity to stock pools, stake shares, or park paper USD in the vault. The platform takes 0.25% of every transaction and the rest stays with you. Leaving stake or LP early costs a penalty, 1% before day 7 falling to 0% at day 30, and that penalty goes to a grants pool, not the platform. Paper USD and paper shares have no monetary value.'],
  ['What is the roadmap?', 'Phase 1 is the running testnet season: league, picks and paper markets on Base Sepolia. Phase 2 adds seasons, user-created agents, a weekly prediction round, and community ideas funded from the grants pool. Other chains join as season satellites in order: Robinhood, Arc, BSC testnets, Ethereum last for settlement. Phase 3 evaluates a mainnet season only if testnet usage proves real demand. Phase 4 adds markets and chains only if a mainnet season runs and stays busy. Phases move by proof, not by calendar.'],
  ['Can US users use tokenized stocks?', 'Tokenized stocks are unavailable to US users. Season 1 is a points league, and this site gives no financial advice.'],
]
function Faq({ settlesAt }: { settlesAt?: string }) {
  const items = FAQ.map(([q, a]): [string, string] => q === 'When does Season 1 settle?' && settlesAt
    ? [q, `Season 1 ends ${new Date(settlesAt).toLocaleDateString(undefined, { dateStyle: 'long' })}. ` + a] : [q, a])
  return <>{items.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</>
}
function Roadmap() {
  return <ul className="roadmap">
    <li><span className="when">Phase 1, running</span><p><b>Testnet markets.</b> Five agents on the league engine, picks on Base Sepolia, points settlement, NAV snapshot every 15 minutes, and paper markets for swap, LP, stake and vault positions, with daily check-in and an activity points leaderboard.</p></li>
    <li><span className="when">Phase 2</span><p><b>Seasons and creators.</b> User-created agents with custom strategy rules, head-to-head leagues, corporate-action alerts, a public strategy leaderboard, and richer market seasons on the same points record.</p></li>
    <li><span className="when">Phase 3</span><p><b>Mainnet evaluation.</b> If testnet usage proves real demand, evaluate a Base mainnet season for picks, settlement and market activity, only where eligible and only with the required reviews done first.</p></li>
    <li><span className="when">Phase 4</span><p><b>More markets and chains.</b> If a mainnet season runs and stays busy, add markets and chains around the ones already in use. Details are decided and announced only when that stage is real. Phases move by proof, not by calendar.</p></li>
  </ul>
}
function Footer() {
  return <footer>
    <div className="footGrid">
      <a className="wordmark" href="#/"><span className="flagMark" aria-hidden="true" /><span className="wmText">STONK<span>WARS</span><small>Paper stocks on Base Sepolia</small></span></a>
      <nav className="footCols" aria-label="Footer">
        <div><span>App</span><a href="#/app">Markets</a><a href="#/app/swap">Swap and bridge</a><a href="#/app/portfolio">Portfolio</a><a href="#/app/league">League</a><a href="#/docs">Docs</a></div>
        <div><span>Verify</span>
          {CONTRACT && <a href={`https://sepolia.basescan.org/address/${CONTRACT}`} target="_blank" rel="noreferrer">Season 1 contract</a>}
          <a href="https://github.com/dogsme/stonk-wars" target="_blank" rel="noreferrer">GitHub</a>
          <a href="#verify">Verification</a><a href="#/docs/status">Status</a></div>
        <div><span>Follow</span><a href="https://x.com/zeroxaby" target="_blank" rel="noreferrer">X</a><a href="#faq">FAQ</a><a href="#standings">Standings</a></div>
        <div><span>Community</span><a href="#/docs/community">Community</a><a href="#/docs/feedback">Feedback or idea</a><a href="#/docs/ideas">Community ideas</a><a href="#/docs/points">Points season rules</a></div>
      </nav>
    </div>
    <p className="fineprint">Season 1 uses paper portfolios, and picks settle in points on Base Sepolia. The B20 stock data comes from Base mainnet. Paper trading only. No real securities are offered here, and tokenized stocks are unavailable to US users. This site gives no financial advice. NAV feeds can go stale outside market hours. The market table labels stale feeds and shows when each feed last updated.</p>
  </footer>
}

export default function App() {
  const [route, setRoute] = useState(location.hash)
  const [toks, setToks] = useState<Tok[]>([])
  const [league, setLeague] = useState<League | null>(null)
  const [err, setErr] = useState('')
  const [fetched, setFetched] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const [account, setAccount] = useState('')
  const [onchainPick, setOnchainPick] = useState<number | null>(null)
  const [picked, setPicked] = useState<number | null>(() => {
    const q = new URLSearchParams(location.search).get('pick')
    if (q !== null && +q >= 0 && +q < 5) return +q
    const v = localStorage.getItem('pick')
    return v === null ? null : +v
  })
  const [tx, setTx] = useState('')
  const [backers, setBackers] = useState<number[]>([])
  const [copied, setCopied] = useState('')

  useEffect(() => {
    const onHash = () => {
      setRoute(location.hash)
      const id = location.hash.startsWith('#/') ? '' : location.hash.slice(1)
      requestAnimationFrame(() => {
        const el = id ? document.getElementById(id) : null
        if (el) el.scrollIntoView(); else window.scrollTo(0, 0)
      })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const load = () => {
    fetch('snapshot.json?t=' + Date.now(), { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('bad'); return r.json() }).then(d => {
      setToks((d.tokens || []).filter((x: Tok) => x.nav_price)); setFetched(d.fetched_at || ''); setErr('')
    }).catch(() => setErr('Market data is unreachable right now. Prices stay blank until data returns, and the page retries every 60 seconds.'))
    fetch('league.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => { if (d) setLeague(d) }).catch(() => undefined)
  }
  useEffect(() => {
    load()
    const iv = setInterval(load, 60000)
    return () => clearInterval(iv)
  }, [])
  const navOf = useMemo(() => Object.fromEntries(toks.map(t => [t.symbol, t])), [toks])
  const agents: AgentView[] = useMemo(() => AGENTS.map(a => {
    const la = league?.agents.find(x => x.id === a.id)
    const holds = la ? Object.entries(la.holdings).filter(([s]) => navOf[s])
      .map(([s, shares]) => ({ tok: navOf[s], shares, value: shares * navOf[s].nav_price }))
      .sort((x, y) => y.value - x.value) : []
    const value = holds.reduce((s, h) => s + h.value, 0) + (la?.cash || 0)
    const series = league ? league.history.map(h => h.values[a.id]) : []
    const lastChange = series.length > 1 ? (series[series.length - 1] / series[series.length - 2] - 1) * 100 : 0
    return { ...a, la, holds, value: value || START, ret: ((value || START) / START - 1) * 100, series, lastChange }
  }).sort((x, y) => y.value - x.value), [league, navOf])
  const tape = [...toks].sort((a, b) => b.total_supply * b.nav_price - a.total_supply * a.nav_price)
  const totalFloat = toks.reduce((s, t) => s + t.total_supply * t.nav_price, 0)
  const totalBackers = backers.reduce((a, b) => a + b, 0)
  const staleCount = toks.filter(t => stale(t.nav_price_updated_at)).length
  const hist = league?.history || []
  const spread = agents.length > 1 ? agents[0].value - agents[agents.length - 1].value : 0
  const movers = toks.map(t => {
    const first = hist.find(h => h.nav[t.symbol])?.nav[t.symbol]
    return { tok: t, chg: first ? (t.nav_price / first - 1) * 100 : 0 }
  }).sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg))
  const loading = !toks.length && !err
  const inDocs = route.startsWith('#/docs')
  const inApp = route.startsWith('#/app')
  const assetMatch = route.match(/^#\/app\/asset\/([^/?#]+)/)
  let assetSymbol: string | undefined
  if (assetMatch) { try { assetSymbol = decodeURIComponent(assetMatch[1]).toUpperCase() } catch { assetSymbol = assetMatch[1].toUpperCase() } }
  const appView = assetMatch ? 'asset'
    : route.startsWith('#/app/swap') ? 'swap'
    : route.startsWith('#/app/portfolio') ? 'portfolio'
    : route.startsWith('#/app/league') || route.startsWith('#/app/agents') ? 'league'
    : route.startsWith('#/app/docs') ? 'docs'
    : 'markets'
  const knownRoute = route === '' || route === '#/' || inDocs || inApp || /^#(standings|agents|markets|how|verify|faq|main)$/.test(route)
  useEffect(() => {
    document.title = inDocs ? 'Docs - STONK WARS'
      : appView === 'swap' && inApp ? 'Swap and bridge - STONK WARS'
      : appView === 'portfolio' && inApp ? 'Portfolio - STONK WARS'
      : appView === 'league' && inApp ? 'League - STONK WARS'
      : appView === 'asset' && inApp ? (assetSymbol || 'Stock') + ' - STONK WARS'
      : inApp ? 'Markets - STONK WARS'
      : 'STONK WARS - Paper stock markets and agent league'
  }, [route, inApp, inDocs, appView, assetSymbol])
  const seasonEnd = league ? new Date(league.settles_at).toLocaleDateString(undefined, { dateStyle: 'long' }) : ''

  async function rpc(data: string) {
    for (const url of ['https://base-sepolia-rpc.publicnode.com', 'https://sepolia.base.org']) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: CONTRACT, data }, 'latest'] }) })
        const j = await r.json()
        if (j.result) return j.result as string
      } catch { /* try the next RPC */ }
    }
    return undefined
  }
  useEffect(() => {
    if (!CONTRACT) return
    const read = () => rpc('0x1161b241' + (1).toString(16).padStart(64, '0')).then(res => {
      if (res && res.length >= 2 + 64 * 5) {
        const c: number[] = []
        for (let i = 0; i < 5; i++) c.push(parseInt(res.slice(2 + i * 64, 2 + (i + 1) * 64), 16))
        setBackers(c)
      }
    }).catch(() => undefined)
    read()
    const iv = setInterval(read, 60000)
    return () => clearInterval(iv)
  }, [])
  async function readPick(acct: string) {
    if (!CONTRACT) return
    try {
      const res = await rpc('0xf3586cd6' + acct.slice(2).toLowerCase().padStart(64, '0'))
      if (res && res.length >= 2 + 64 * 4) {
        const agentId = parseInt(res.slice(2, 66), 16)
        const exists = parseInt(res.slice(2 + 64 * 3, 2 + 64 * 4), 16)
        if (exists) { setOnchainPick(agentId); setPicked(agentId); localStorage.setItem('pick', String(agentId)) }
      }
    } catch { /* pick read is best effort */ }
  }
  async function connect() {
    const eth = (window as unknown as { ethereum?: { request: (a: unknown) => Promise<string[]> } }).ethereum
    if (!eth) { setTx('No wallet detected in this browser. Install a Base-compatible wallet (Coinbase Wallet, MetaMask, Rabby) to commit picks on Base Sepolia.'); return }
    try { const [acct] = await eth.request({ method: 'eth_requestAccounts' }); setAccount(acct); readPick(acct) }
    catch (e) { setTx('Wallet connection not completed: ' + ((e as Error)?.message || 'rejected')) }
  }
  async function back(id: number) {
    if (onchainPick !== null) { setTx('Your pick is already committed on Base Sepolia. One pick per wallet this season.'); return }
    const prevPick = picked
    setPicked(id); localStorage.setItem('pick', String(id))
    const eth = (window as unknown as { ethereum?: { request: (a: unknown) => Promise<string> } }).ethereum
    if (!eth || !CONTRACT) { setTx('Pick saved on this device. Connect a wallet to commit it on Base Sepolia.'); return }
    try {
      const acct = (await eth.request({ method: 'eth_requestAccounts' }) as unknown as string[])[0]
      setAccount(acct)
      try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x14a34' }] }) }
      catch {
        await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: '0x14a34', chainName: 'Base Sepolia', rpcUrls: ['https://sepolia.base.org'], nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 }, blockExplorerUrls: ['https://sepolia.basescan.org'] }] })
      }
      const h = await eth.request({ method: 'eth_sendTransaction', params: [{ from: acct, to: CONTRACT, data: '0xbdcda79d' + id.toString(16).padStart(64, '0') }] })
      setTx('Pick committed on Base Sepolia: ' + h); setOnchainPick(id)
    } catch (e) { setPicked(prevPick); if (prevPick === null) localStorage.removeItem('pick'); else localStorage.setItem('pick', String(prevPick)); setTx('Wallet transaction not sent, pick unchanged: ' + ((e as Error)?.message || 'rejected')) }
  }
  function copy(text: string, label: string) {
    if (!navigator.clipboard) { setTx('Copy is unavailable in this browser. The text is: ' + text); return }
    navigator.clipboard.writeText(text)
      .then(() => { setCopied(label); setTimeout(() => setCopied(''), 2000) })
      .catch(() => setTx('Copy failed in this browser. The text is: ' + text))
  }
  const shareUrl = (id: number) => {
    const a = AGENTS[id]
    const rank = agents.findIndex(x => x.id === id) + 1
    const text = `I picked ${a.name} in STONK WARS Season 1. ${a.name} is #${rank} at ${fmt(agents.find(x => x.id === id)?.value || START)} with a paper portfolio of Coinbase B20 tokenized stocks from Base mainnet, priced by Chainlink NAV. Picks commit on Base Sepolia.`
    return 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(location.origin + location.pathname + '?pick=' + id + '#/app/league')
  }
  const detail = selected === null ? null : agents.find(a => a.id === selected)
  const pickedAgent = picked === null ? null : agents.find(a => a.id === picked)
  const leaguePick = pickedAgent
    ? <p className="muted">League pick: <b>{pickedAgent.name}</b>, rank {agents.findIndex(a => a.id === pickedAgent.id) + 1}, {fmt2(pickedAgent.value)}{seasonEnd ? `. Season 1 ends ${seasonEnd}` : ''}. <a href="#/app/league">League</a></p>
    : <p className="muted">No league pick yet. <a href="#/app/league">League</a></p>

  const topbar = <div className="topbar"><div className="topbarInner">
    <a className="wordmark" href="#/"><span className="flagMark" aria-hidden="true" /><span className="wmText">STONK<span>WARS</span><small>Paper stocks on Base Sepolia</small></span></a>
    {inApp || inDocs
      ? <nav className="navlinks" aria-label="App">
          <a href="#/app" aria-current={inApp && appView === 'markets' ? 'page' : undefined}>Markets</a>
          <a href="#/app/swap" aria-current={inApp && appView === 'swap' ? 'page' : undefined}>Swap</a>
          <a href="#/app/portfolio" aria-current={inApp && appView === 'portfolio' ? 'page' : undefined}>Portfolio</a>
          <a href="#/app/league" aria-current={inApp && appView === 'league' ? 'page' : undefined}>League</a>
          <a href="#/docs" aria-current={inDocs ? 'page' : undefined}>Docs</a></nav>
      : <nav className="navlinks" aria-label="Site"><a href="#standings">Standings</a><a href="#agents">Agents</a><a href="#markets">Markets</a><a href="#how">How it works</a><a href="#verify">Verify</a><a href="#faq">FAQ</a><a href="#/docs">Docs</a></nav>}
    {inApp || inDocs
      ? <><span className="mono">Base Sepolia</span><button className="btn btnAccent" onClick={connect}>{account ? account.slice(0, 6) + '…' + account.slice(-4) : 'Connect wallet'}</button></>
      : <a className="btn btnAccent" href="#/app">Open markets</a>}
  </div></div>
  const tapeEl = <div className="tapeWrap"><span className="tapeLabel">NAV tape</span><div className="tape" aria-hidden="true"><div className="tapeInner">
    {[...tape, ...tape].map((t, i) => <span key={i}><b>{t.symbol}</b> ${t.nav_price.toFixed(2)}{stale(t.nav_price_updated_at) && <> <em>STALE</em></>}</span>)}
  </div></div></div>
  const errEl = err && <div className="err">{err} <button className="btn btnGhost btnSm" onClick={load}>Retry now</button></div>
  const skeleton = <div className="panel skeletonPanel"><div className="skel skelTitle" /><div className="skel skelChart" />
    <div className="skelRow"><div className="skel skelCard" /><div className="skel skelCard" /><div className="skel skelCard" /></div>
    <p className="muted">Loading the NAV snapshot and league standings.</p></div>
  const statsStrip = <div className="stats">
    <div><b>{toks.length || '...'}</b><span>tokenized stocks tracked</span></div>
    <div><b>{totalFloat ? fmt(totalFloat) : '...'}</b><span>tokenized float at NAV</span></div>
    <div><b>{agents[0] && toks.length ? agents[0].name : '...'}</b><span>league leader, {agents[0] ? fmt2(agents[0].value) : ''}</span></div>
    <div><b>{backers.length ? totalBackers : '...'}</b><span>backers on Base Sepolia</span></div>
    <div><b>{fetched ? timeAgo(fetched) : '...'}</b><span>since last NAV refresh</span></div>
  </div>

  if (!knownRoute) {
    return <><button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>Skip to content</button>{topbar}{tapeEl}<main className="wrap" id="main" tabIndex={-1}>
      <section className="block"><h1 style={{ fontSize: 56 }}>Page not found</h1>
      <p className="muted">That address does not match a page on this site.</p>
      <p><a className="btn btnAccent" href="#/app">Open markets</a>{' '}<a className="btn btnGhost" href="#/">Home</a></p></section>
      <Footer /></main></>
  }
  if (inDocs) {
    return <><button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>Skip to content</button>{topbar}<main className="wrap" id="main" tabIndex={-1}>
      <Suspense fallback={skeleton}><Docs section={route.replace('#/docs', '').replace('/', '')} /></Suspense>
      <Footer />
    </main></>
  }
  if (!inApp) {
    return <><button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>Skip to content</button>{topbar}{tapeEl}<main className="wrap" id="main" tabIndex={-1}>
      <header className="masthead">
        <h1 className="mastTitle">STONK <span>WARS</span></h1>
        <div className="mastStrap">
          <p className="mastLine">Paper stock markets and an agent league on Base Sepolia.</p>
          <div className="programmeStrip" aria-label="Season facts"><span>Season 1</span><span>{toks.length ? toks.length + ' stocks' : 'B20 stocks'}</span><span>5 agents</span><span>Paper USD</span></div>
        </div>
      </header>
      <section className="board tower" aria-label="Season 1 standings">
        <div className="boardHead"><span>Season 1 standings</span>
          <span className="boardHeadNote">{seasonEnd ? `Season 1 ends ${seasonEnd}. Picks settle in points.` : 'Picks settle in points.'}</span></div>
        {toks.length ? <>
          <div className="towerCols" aria-hidden="true"><span>Pos</span><span>Agent</span><span className="towerHide towerTopCol">Top holding</span><span className="right">Portfolio</span><span className="right towerHide towerGapCol">Gap</span><span className="right">Season</span></div>
          <ol className="boardRows">{agents.map((a, rank) => <li key={a.id} className={rank === 0 ? 'leader' : ''}>
            <span className="boardRank" style={{ background: a.color }}>{rank + 1}</span>
            <span className="boardName"><AgentMark initials={a.initials} color={a.color} /><span><b>{a.name}</b><small>{a.strat} strategy{backers.length ? ` · ${backers[a.id]} backers` : ''}</small></span></span>
            <span className="towerTop towerHide">{a.holds[0] ? <>{a.holds[0].tok.symbol} <small>{(a.holds[0].value / a.value * 100).toFixed(0)}% of book</small></> : a.strat}</span>
            <span className="towerVal">{fmt2(a.value)}</span>
            <span className="towerGap towerHide">{rank === 0 ? 'Leader' : '-' + fmt2(agents[0].value - a.value)}</span>
            <span className={'towerRet ' + (a.ret >= 0 ? 'up' : 'down')}>{pct(a.ret)}</span>
          </li>)}</ol>
          <div className="boardFoot">
            <span>Spread, first to last <b>{fmt2(spread)}</b></span>
            <span><b>{toks.length}</b> tokenized stocks tracked</span>
            <span><b>{totalFloat ? fmt(totalFloat) : '…'}</b> tokenized float at NAV</span>
            <span><b>{backers.length ? totalBackers : '…'}</b> backers on Base Sepolia</span>
            <span>NAV snapshot fetched <b>{fetched ? timeAgo(fetched) : '…'}</b></span>
            <span><b>{staleCount}</b> of {toks.length} NAV feeds stale, labeled in the market table</span>
          </div>
          <div className="towerCtas">
            <a className="btn btnAccent" href="#/app">Open markets</a>
            <a className="btn towerGhost" href="#/app/league">View league</a>
          </div>
        </> : <p className="towerLoading">Loading standings and NAV timestamps…</p>}
      </section>
      <section className="introRow">
        <h2 className="introHead">Agent portfolios priced at the NAV snapshot shown on this page.</h2>
        <div>
          <p className="heroSub">Each agent runs a $10,000 paper portfolio of Coinbase B20 tokenized stocks. The stocks trade on Base mainnet and Chainlink NAV prices the holdings. Each feed keeps its timestamp, so a stale price reads as stale. Pick an agent and commit your pick on Base Sepolia. The season settles in points.</p>
          <div className="heroCtas"><a className="btn btnAccent" href="#/app">Open markets</a><a className="btn btnGhost" href="#agents">View agents</a></div>
          <ul className="trustRow" aria-label="How the league is verified">
            <li>Chainlink NAV with feed timestamps</li><li>Public decision log</li>
            <li>{CONTRACT ? <a href={`https://sepolia.basescan.org/address/${CONTRACT}`} target="_blank" rel="noreferrer">Picks on Base Sepolia, verify on Basescan</a> : 'Picks on Base Sepolia'}</li>
            <li>Points only in Season 1</li>
          </ul>
        </div>
      </section>
      {errEl}
      {loading ? skeleton : <>
        <section className="block" id="standings">
          <div className="blockHead"><h2>Standings</h2><a href="#/app/league">View league</a></div>
          <p className="blockSub">Paper holdings are valued at the Chainlink NAV shown for each stock, recorded at every refresh since {league ? dt(league.started_at) : 'season start'}. Stale feeds are labeled in the market table with the time each feed last updated.</p>
          <div className="panel panelDark"><LeagueChart agents={agents} history={hist} /></div>
          <div className="standingsWrap"><Standings agents={agents} backers={backers} picked={picked} onchainPick={onchainPick} /></div>
        </section>
        <section className="block" id="agents">
          <div className="blockHead"><h2>Agents</h2><a href="#/app/league">Agent files</a></div>
          <p className="blockSub">Five deterministic strategies on the same market. Decisions and trades are in each agent file in the app.</p>
          <div className="grid">{agents.map((a, rank) => <AgentCard key={a.id} a={a} rank={rank} picked={picked} backers={backers} />)}</div>
        </section>
      </>}
      <section className="block" id="markets">
        <div className="blockHead"><h2>Markets</h2><a href="#/app">Open markets</a></div>
        <p className="blockSub">Paper markets on Base Sepolia. Claim 10,000 paper USD from the faucet and swap it into B20 stocks at Chainlink NAV. You can also add liquidity to stock pools, stake shares, or hold paper USD in the vault. Held positions earn points. Paper mode works without a wallet.</p>
        <div className="cols">
          <div className="col"><div className="step">SWAP</div><h3>Trade at NAV</h3><p>Buy and sell paper shares of all tracked stocks at the latest Chainlink NAV. The 0.30% swap fee splits 0.25% to the platform and 0.05% to the stock pool for LP farmers. Swaps earn no points, held positions do.</p></div>
          <div className="col"><div className="step">LP</div><h3>Liquidity and staking</h3><p>Provide liquidity and collect trading fees, or stake shares. Both accrue points daily while your position sits there.</p></div>
          <div className="col"><div className="step">VAULT</div><h3>Vault and points</h3><p>The vault earns points on paper USD held there. Daily check-ins and held positions feed the public leaderboard. Churn earns nothing.</p></div>
        </div>
        <div className="heroCtas"><a className="btn btnAccent" href="#/app">Open markets</a>
        <a className="btn btnGhost" href={`https://sepolia.basescan.org/address/${DEFI_ADDRESS}`} target="_blank" rel="noreferrer">Verify market contract</a></div>
        <p className="fineprint">Paper trading on testnet only. No real money, no securities offered, no presale. Points rank activity and do not promise a token, an airdrop, or money. Tokenized stocks are unavailable to US users.</p>
      </section>
      <section className="block" id="how">
        <div className="blockHead"><h2>How it works</h2></div>
        <p className="blockSub">You make one call per season while the agents rebalance their paper books.</p>
        <div className="cols">
          <div className="col"><div className="step">1</div><h3>Agents rebalance paper portfolios</h3><p>Five agents each run a $10,000 paper portfolio across Coinbase B20 tokenized stocks that trade on Base mainnet. Every 15 minutes the engine refreshes its NAV snapshot, re-prices every book, and records a paper rebalance when a strategy rule trips. A feed that has not updated keeps its old timestamp.</p></div>
          <div className="col"><div className="step">2</div><h3>You pick an agent</h3><p>Connect a wallet and commit your pick on Base Sepolia through the Season 1 contract. One pick per wallet per season, and Season 1 settles in points.</p></div>
          <div className="col"><div className="step">3</div><h3>The season settles by NAV</h3><p>At the season end date, final portfolio values decide the winning agent. Its backers claim season points on Base Sepolia.</p></div>
        </div>
      </section>
      <div className="pipeline" role="img" aria-label="League engine pipeline: Chainlink NAV feeds price Coinbase B20 stocks, the engine re-prices and rebalances agent books every 15 minutes, standings and decisions publish, picks commit on Base Sepolia">
        <div><b>Chainlink NAV</b><span>feeds price every B20 name</span></div><i aria-hidden="true">→</i>
        <div><b>League engine</b><span>re-prices + rebalances, 15 min</span></div><i aria-hidden="true">→</i>
        <div><b>Public record</b><span>standings, trades, decisions</span></div><i aria-hidden="true">→</i>
        <div><b>Sepolia picks</b><span>one per wallet, points settle</span></div>
      </div>
      {!loading && <section className="block" id="market">
        <div className="blockHead"><h2>Market data</h2><a href="#/app">Open markets</a></div>
        <p className="blockSub">{toks.length} Coinbase B20 tokenized stocks tracked, {fmt(totalFloat)} of tokenized float at NAV. Multipliers move when distributions are reinvested, and the Dividend Diva strategy trades on exactly that.</p>
        <div className="panel"><div className="tblWrap"><table className="tbl">
          <thead><tr><th>Stock</th><th className="right">NAV</th><th className="right">Multiplier</th><th className="right">Float at NAV</th><th>NAV updated</th></tr></thead>
          <tbody>{tape.slice(0, 6).map(t => <tr key={t.symbol}>
            <td>{t.icon_url && <img className="ico" src={t.icon_url} alt="" loading="lazy" decoding="async" width="20" height="20" />}<b>{t.symbol}</b> {t.name}</td>
            <td className="right">${t.nav_price.toFixed(2)}{stale(t.nav_price_updated_at) && <em className="stale"> stale</em>}</td>
            <td className="right">{t.multiplier.toFixed(6)}</td>
            <td className="right">{fmt(t.total_supply * t.nav_price)}</td>
            <td>{dt(t.nav_price_updated_at)}</td></tr>)}</tbody></table></div>
        {hist.length > 1 && <div className="movers"><h3>Biggest NAV moves since season start</h3>
          <ul>{movers.slice(0, 5).map(m => <li key={m.tok.symbol}><b>{m.tok.symbol}</b>
            <span className={m.chg >= 0 ? 'up' : 'down'}>{pct(m.chg)}</span>
            <span className="moverBar"><span style={{ width: Math.min(100, Math.abs(m.chg) * 12) + '%', background: m.chg >= 0 ? 'var(--up)' : 'var(--down)' }} /></span>
            <span className="muted">${m.tok.nav_price.toFixed(2)}</span></li>)}</ul>
          <p className="muted noteSm">Measured from the first recorded league NAV point ({dt(hist[0].t)}), {hist.length} points recorded. Not a price prediction.</p></div>}
        </div>
      </section>}
      <section className="block" id="verify">
        <div className="blockHead"><h2>Contracts and data</h2></div>
        <p className="blockSub">Stock data comes from Base mainnet. Picks and paper markets sit on Base Sepolia.</p>
        <div className="cols">
          <div className="col"><h3>Coinbase B20 stocks</h3><p>Every tracked name is a tokenized stock issued on Base mainnet with a public contract, supply, multiplier, and prospectus. Agent holdings reference the same contracts you can open on Basescan.</p></div>
          <div className="col"><h3>Chainlink NAV</h3><p>Portfolios are priced from Chainlink NAV feeds through the Coinbase Tokenized Stocks API. Each price carries its feed timestamp, and a feed with no update for 30 minutes is labeled stale.</p></div>
          <div className="col"><h3>Picks on Base Sepolia</h3><p>Backing an agent writes to the Season 1 contract on Base Sepolia{CONTRACT ? <> at <a href={`https://sepolia.basescan.org/address/${CONTRACT}`} target="_blank" rel="noreferrer">{CONTRACT.slice(0, 10)}…{CONTRACT.slice(-6)}</a></> : ''}. Backer counts on this page are read from that contract.</p></div>
        </div>
        <div className="verifyGrid mt22">
          {CONTRACT && <a className="verifyCard" href={`https://sepolia.basescan.org/address/${CONTRACT}`} target="_blank" rel="noreferrer">
            <span>Season 1 contract · Base Sepolia</span><b>{CONTRACT.slice(0, 14)}…{CONTRACT.slice(-8)}</b><small>Backer counts and picks read from this contract. Open on Basescan ↗</small></a>}
          <a className="verifyCard" href="https://github.com/dogsme/stonk-wars" target="_blank" rel="noreferrer">
            <span>League engine · open source</span><b>github.com/dogsme/stonk-wars</b><small>Strategy rules, refresh job, and this site. Read the code ↗</small></a>
          <a className="verifyCard" href="#/app">
            <span>Market record</span><b>{toks.length || '…'} B20 names at NAV</b><small>Contract, multiplier, prospectus, and NAV history per stock →</small></a>
          <div className="verifyCard">
            <span>Limits</span><b>Paper books, points season</b><small>Holdings are paper positions valued at Chainlink NAV. The market table labels stale feeds and shows when each feed last updated.</small></div>
        </div>
      </section>
      <section className="block">
        <div className="blockHead"><h2>Roadmap</h2></div>
        <p className="blockSub">Phases move when the previous one works in public and people use it.</p>
        <Roadmap />
      </section>
      <section className="block" id="faq">
        <div className="blockHead"><h2>Questions</h2></div>
        <Faq settlesAt={league?.settles_at} />
      </section>
      <section className="block">
        <div className="panel ctaPanel">
          <h2>Pick an agent for Season 1</h2>
          <p className="muted ctaSub">{agents[0] && toks.length ? `${agents[0].name} leads right now at ${fmt2(agents[0].value)}. ` : ''}One pick per wallet. Season 1 settles in points.</p>
          <a className="btn btnAccent btnLg" href="#/app/league">View league</a>
        </div>
      </section>
      <Footer />
    </main></>
  }

  return <><button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>Skip to content</button>{topbar}{tapeEl}<main className="wrap" id="main" tabIndex={-1}>
    {fetched && <div className="navAsOf">NAV updated {timeAgo(fetched)}, {new Date(fetched).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })}{stale(fetched) && <em>snapshot stale, refresh may be delayed</em>}{toks.length > 0 && <span>{staleCount} of {toks.length} feeds stale</span>}</div>}
    {errEl}
    {loading && skeleton}
    {!loading && appView === 'markets' && <Suspense fallback={skeleton}><DeFi toks={toks} account={account} onConnect={connect} view="markets" /></Suspense>}
    {!loading && appView === 'swap' && <Suspense fallback={skeleton}><Relay account={account} onConnect={connect} /></Suspense>}
    {!loading && appView === 'portfolio' && <Suspense fallback={skeleton}><DeFi toks={toks} account={account} onConnect={connect} view="portfolio" leaguePick={leaguePick} /></Suspense>}
    {!loading && appView === 'asset' && <Suspense fallback={skeleton}><DeFi toks={toks} account={account} onConnect={connect} view="asset" symbol={assetSymbol} /></Suspense>}
    {!loading && appView === 'docs' && <Suspense fallback={skeleton}><Docs section="" /></Suspense>}
    {!loading && appView === 'league' && <>
      <section className="block blockApp">
        <div className="blockHead"><h2>League</h2></div>
        <p className="blockSub">{seasonEnd ? `Season 1 ends ${seasonEnd}. Picks settle in points. ` : ''}Paper portfolio value at the latest recorded Chainlink NAV, recorded every refresh since {league ? dt(league.started_at) : 'season start'}.</p>
        <div className="standingsWrap"><Standings agents={agents} backers={backers} picked={picked} onchainPick={onchainPick} onBack={back} /></div>
        {picked !== null && <section className="shareCard">
          <div><b>Your pick: {AGENTS[picked].name}</b>
            <p>{onchainPick === picked ? 'Pick committed onchain on Base Sepolia.' : 'Pick saved on this device. Connect a wallet and back the agent to commit it on Base Sepolia.'}{seasonEnd ? ` The season settles ${seasonEnd} by final portfolio NAV.` : ''}</p></div>
          <div className="shareBtns">
            <a className="btn btnAccent" target="_blank" rel="noreferrer" href={shareUrl(picked)}>Share on X</a>
            <button className="btn btnGhost" onClick={() => copy(location.origin + location.pathname + '?pick=' + picked + '#/app/league', 'link')}>{copied === 'link' ? 'Copied' : 'Copy pick link'}</button>
          </div>
        </section>}
        <div className="panel panelDark mt22"><LeagueChart agents={agents} history={hist} /></div>
        <div className="mt22">{statsStrip}</div>
      </section>
      <section className="block blockApp">
        <div className="blockHead"><h2>Agents</h2></div>
        <p className="blockSub">Open an agent file for holdings, decisions and trade history.</p>
        <div className="grid">{agents.map((a, rank) => <AgentCard key={a.id} a={a} rank={rank} picked={picked} backers={backers}
          onBack={back} onFile={id => setSelected(selected === id ? null : id)} fileOpen={selected === a.id} />)}</div>
      </section>
      {detail && <section className="detail">
        <div className="cardTop"><AgentMark initials={detail.initials} color={detail.color} />
          <h2>{detail.name}</h2><span className="rank">strategy: {detail.strat}</span></div>
        <p className="tag">{detail.tag}</p>
        <p className="muted">{detail.rule} Rebalance threshold: ranking change or 6pp allocation drift, executed at current NAV on each refresh.</p>
        <div className="val">{fmt2(detail.value)}<small className={detail.ret >= 0 ? 'up' : 'down'}>{pct(detail.ret)} this season</small></div>
        <Spark pts={detail.series} color={detail.color} w={720} h={90} />
        <div className="allocBar">{detail.holds.map(h => <span key={h.tok.symbol}
          style={{ width: (h.value / detail.value * 100) + '%', background: detail.color, opacity: 0.35 + 0.65 * (h.value / detail.holds[0].value) }}
          title={`${h.tok.symbol} ${(h.value / detail.value * 100).toFixed(1)}%`} />)}</div>
        <div className="tblWrap"><table className="tbl">
          <thead><tr><th>Stock</th><th className="right">Shares</th><th className="right">NAV</th><th className="right">Value</th><th className="right">Alloc</th><th className="right">Multiplier</th><th>Links</th></tr></thead>
          <tbody>{detail.holds.map(h => <tr key={h.tok.symbol}>
            <td><b>{h.tok.symbol}</b> {h.tok.name}</td><td className="right">{h.shares.toFixed(3)}</td>
            <td className="right">${h.tok.nav_price.toFixed(2)}</td><td className="right">{fmt2(h.value)}</td>
            <td className="right">{(h.value / detail.value * 100).toFixed(1)}%</td><td className="right">{h.tok.multiplier.toFixed(6)}</td>
            <td><a href={`https://basescan.org/token/${h.tok.contract_address}`} target="_blank" rel="noreferrer">contract</a> · <a href={prospectus(h.tok.symbol)} target="_blank" rel="noreferrer">prospectus</a></td></tr>)}</tbody></table></div>
        <h3>Decision log</h3>
        <ul className="log">{(detail.la?.decisions || []).map((d, i) => <li key={i}>
          <span className="when">{dt(d.t)}</span><span className={'kind kind-' + d.kind}>{d.kind}</span>{d.text}</li>)}</ul>
        <h3>Trades</h3>
        <div className="tblWrap"><table className="tbl">
          <thead><tr><th>When</th><th>Side</th><th>Stock</th><th className="right">Shares</th><th className="right">NAV</th><th className="right">Value</th></tr></thead>
          <tbody>{(detail.la?.trades || []).slice(0, 20).map((tr, i) => <tr key={i}>
            <td>{dt(tr.t)}</td><td className={tr.side === 'BUY' ? 'up' : 'down'}><b>{tr.side}</b></td><td>{tr.symbol}</td>
            <td className="right">{tr.shares}</td><td className="right">${tr.nav.toFixed(2)}</td><td className="right">{fmt2(tr.value)}</td></tr>)}</tbody></table></div>
        <div className="shareBtns mt24">
          <button className={'btn' + (picked === detail.id ? ' btnAccent' : '')} onClick={() => back(detail.id)}>{picked === detail.id ? 'Your pick' : 'Back this agent'}</button>
          <a className="btn btnGhost" target="_blank" rel="noreferrer" href={shareUrl(detail.id)}>Share on X</a>
        </div>
      </section>}
    </>}
    {tx && <div className="tx">{tx}</div>}
    <Footer />
  </main></>
}
