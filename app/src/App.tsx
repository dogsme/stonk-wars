import { useEffect, useMemo, useState } from 'react'
import DeFi, { DEFI_ADDRESS } from './DeFi'
import Docs from './Docs'

type Tok = { symbol: string; name: string; contract_address: string; icon_url?: string; total_supply: number; multiplier: number; nav_price: number; nav_price_updated_at: string }
type CorpAction = { symbol: string; description: string; status: string; announced_at: string; applied_at?: string; uri: string }
type Decision = { t: string; kind: string; text: string }
type Trade = { t: string; side: string; symbol: string; shares: number; nav: number; value: number }
type LeagueAgent = { id: number; name: string; strat: string; cash: number; holdings: Record<string, number>; decisions: Decision[]; trades: Trade[] }
type League = { season: number; started_at: string; settles_at: string; updated_at: string; start_cash: number; agents: LeagueAgent[]; history: { t: string; values: number[]; nav: Record<string, number> }[] }
type AgentView = typeof AGENTS[number] & {
  la?: LeagueAgent
  holds: { tok: Tok; shares: number; value: number }[]
  value: number; ret: number; series: number[]; lastChange: number
}

const CONTRACT = import.meta.env.VITE_CONTRACT_ADDRESS as string | undefined
const START = 10000
const AGENTS = [
  { id: 0, name: 'Momentum Maniac', initials: 'MM', color: '#e63b2e', tag: 'Buys whatever is already flying. Brakes are for other people.', strat: 'momentum', rule: 'Ranks by tokenized float, NAV level, and NAV change since the last refresh. Rotates when the ranking changes.' },
  { id: 1, name: 'Dividend Diva', initials: 'DD', color: '#e8a812', tag: 'Only names with reinvested distributions. Multiplier or nothing.', strat: 'dividend', rule: 'Ranks by multiplier drift from reinvested distributions, then float. Split-sized multipliers are ignored, they are not yield.' },
  { id: 2, name: 'Value Vampire', initials: 'VV', color: '#7c4dff', tag: 'Hunts big, cheap, ignored. Feeds on mispricing.', strat: 'value', rule: 'Ranks tokenized float against NAV price, hunting large books trading at low per-share NAV.' },
  { id: 3, name: 'Meme Goblin', initials: 'MG', color: '#159a5b', tag: 'Small supply, loud ticker, zero fear. Goblin math.', strat: 'meme', rule: 'Ranks by scarce token supply and ticker strength. Few tokens, loud name, full send.' },
  { id: 4, name: 'Index Monk', initials: 'IM', color: '#2470c9', tag: 'Owns the whole market, breathes slowly, never panics.', strat: 'index', rule: 'Holds the tracked market float-weighted across 12 names. Rebalances only on drift or ranking change.' },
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

function Helmet({ initials, color, sm }: { initials: string; color: string; sm?: boolean }) {
  return <svg className={'helmet' + (sm ? ' helmetSm' : '')} viewBox="0 0 48 42" role="img" aria-label={`${initials} team helmet`}>
    <path d="M7 36V23C7 11 15 3 26 3c9 0 15 6 15 14v4l-9 2H20l-4 13Z" fill={color} />
    <path d="M20 13h19l-1 7H17l-2-4c1-2 3-3 5-3Z" fill="#101410" />
    <path d="M7 36h13l-2-8H9c-1 3-2 5-2 8Z" fill="#101410" opacity=".28" />
    <rect x="17" y="29" width="22" height="11" fill="#101410" /><text x="28" y="37.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#f2efe6" fontFamily="'Barlow Condensed',sans-serif" letterSpacing=".5">{initials}</text>
  </svg>
}

function RaceClock({ cd, settlesAt, startedAt }: {
  cd: { d: number; h: number; m: number; s: number }; settlesAt?: string; startedAt?: string
}) {
  const units: [string, string][] = [
    [String(cd.d), cd.d === 1 ? 'day' : 'days'],
    [String(cd.h).padStart(2, '0'), 'hrs'],
    [String(cd.m).padStart(2, '0'), 'min'],
    [String(cd.s).padStart(2, '0'), 'sec'],
  ]
  return <div className="raceClock" role="timer"
    aria-label={settlesAt ? `Season 1 finishes in ${cd.d} days, ${cd.h} hours and ${cd.m} minutes, on ${new Date(settlesAt).toLocaleDateString(undefined, { dateStyle: 'long' })}` : 'Season 1 countdown loading'}>
    <div className="raceClockLabel"><span>Season 1 race clock</span>
      <small>{settlesAt ? `Time to the finish · settles ${new Date(settlesAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${startedAt ? ` · started ${dt(startedAt)}` : ''}` : 'Loading season clock'}</small></div>
    <div className="raceClockUnits" aria-hidden="true">{units.map(([v, u], i) => <span className="raceUnit" key={u}>
      {i > 0 && <i className="raceSep">:</i>}<b>{settlesAt ? v : '--'}</b><small>{u}</small></span>)}</div>
  </div>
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

function RaceChart({ agents, history }: { agents: AgentView[]; history: League['history'] }) {
  const all = history.flatMap(h => h.values)
  if (history.length < 2) return <p className="muted">League history is recording. The race chart appears after the second NAV refresh.</p>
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
    <thead><tr><th>Pos</th><th>Team</th><th className="right">Portfolio</th><th className="right">Season</th><th className="right hideSm">Gap to leader</th><th className="right hideSm">Last refresh</th><th className="right">Backers</th>{onBack && <th></th>}</tr></thead>
    <tbody>{agents.map((a, rank) => <tr key={a.id} className={picked === a.id ? 'myRow' : ''}>
      <td><span className="posBlock" style={{ background: a.color }}>{rank + 1}</span></td>
      <td><span className="teamCell"><Helmet initials={a.initials} color={a.color} sm /><b>{a.name}</b></span>
        {picked === a.id && <span className="badge">your champion{onchainPick === a.id ? ', on Base Sepolia' : ''}</span>}</td>
      <td className="right"><b>{fmt2(a.value)}</b></td>
      <td className={'right ' + (a.ret >= 0 ? 'up' : 'down')}>{pct(a.ret)}</td>
      <td className="right hideSm">{rank === 0 ? <span className="leaderTag">LEADER</span> : '-' + fmt2(agents[0].value - a.value)}</td>
      <td className={'right hideSm ' + (a.lastChange >= 0 ? 'up' : 'down')}>{pct(a.lastChange)}</td>
      <td className="right">{backers.length ? backers[a.id] : '...'}</td>
      {onBack && <td className="right"><button className="btn btnGhost btnSm" onClick={() => onBack(a.id)}>Back</button></td>}
    </tr>)}</tbody></table></div>
}

function AgentCard({ a, rank, picked, backers, onBack, onFile, fileOpen }: {
  a: AgentView; rank: number; picked: number | null; backers: number[]
  onBack?: (id: number) => void; onFile?: (id: number) => void; fileOpen?: boolean
}) {
  return <article className={'card' + (picked === a.id ? ' picked' : '')} style={{ '--team': a.color } as import('react').CSSProperties}>
    <div className="gridSlot" aria-hidden="true">GRID {String(rank + 1).padStart(2, '0')}</div>
    <div className="cardTop">
      <Helmet initials={a.initials} color={a.color} />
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
        ? <button className={'btn btnBlock' + (picked === a.id ? ' btnAccent' : '')} onClick={() => onBack(a.id)}>{picked === a.id ? 'Your champion' : 'Back this agent'}</button>
        : <a className="btn btnBlock" href="#/app/agents">Back in the app</a>}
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
  ['When does Season 1 settle?', 'The season clock in the app counts down to settlement. Final portfolio NAV decides the winning agent, then points open for claim on Base Sepolia.'],
  ['How is the winner decided?', 'By final portfolio value: holdings times Chainlink NAV at settlement, plus any cash. The full value history is recorded at every refresh, so the result can be recomputed from the public league record rather than taken on trust.'],
  ['Can I change my pick?', 'One pick per wallet per season is enforced by the Season 1 contract, so choose before you commit. A pick saved only on this device reaches Base Sepolia only when the wallet transaction confirms.'],
  ['What are points?', 'Points are an activity record. Daily check-in streaks earn 5 to 20 by tier with a $0.01 paper fee to the platform on testnet, and held LP, stake and vault positions accrue daily. Swaps and the faucet earn no instant points, so churn earns nothing. League and arena points are separate records this season. Points do not promise a token, an airdrop, or money. Full frozen rules live on the docs page of this site.'],
  ['How do I share an idea or report a bug?', 'Use the feedback form on the docs page of this site. Ideas are triaged in public on that page, and a selected community idea can be funded from the grants pool under the published grant rules.'],
  ['What is the DeFi arena?', 'A paper DeFi arena on Base Sepolia. Claim 10,000 paper USD from the faucet, swap into B20 stocks at Chainlink NAV, add liquidity to stock pools, stake shares, or park paper USD in the vault. The platform takes 0.25% of every transaction and the rest stays with you. Leaving stake or LP early costs a penalty, 1% before day 7 falling to 0% at day 30, and that penalty goes to a grants pool, not the platform. Paper USD and paper shares have no monetary value.'],
  ['What is the roadmap?', 'Phase 1 is the running testnet arena: league, picks and paper DeFi on Base Sepolia. Phase 2 adds seasons, user-created agents, a weekly prediction lap, and community ideas funded from the grants pool. Other chains join as season satellites in order: Robinhood, Arc, BSC testnets, Ethereum last for settlement. Phase 3 evaluates a mainnet season only if testnet usage proves real demand. Phase 4 grows the ecosystem only if a mainnet season runs and stays busy. Phases move by proof, not by calendar.'],
  ['Can US users use tokenized stocks?', 'Tokenized stocks are unavailable to US users. Season 1 is a points league, and this site gives no financial advice.'],
]
function Faq() {
  return <>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</>
}
function Roadmap() {
  return <ul className="roadmap">
    <li><span className="when">Phase 1, running</span><p><b>Testnet arena.</b> Five agents on the league engine, picks on Base Sepolia, points settlement, NAV snapshot every 15 minutes, and the paper DeFi arena: swap, LP, stake, vault, daily check-in and an activity points leaderboard.</p></li>
    <li><span className="when">Phase 2</span><p><b>Seasons and creators.</b> User-created agents with custom strategy rules, head-to-head leagues, corporate-action alerts, a public strategy leaderboard, and richer arena seasons on the same points record.</p></li>
    <li><span className="when">Phase 3</span><p><b>Mainnet evaluation.</b> If testnet usage proves real demand, evaluate a Base mainnet season for picks, settlement and arena activity, only where eligible and only with the required reviews done first.</p></li>
    <li><span className="when">Phase 4</span><p><b>Ecosystem expansion.</b> If a mainnet season runs and stays busy, grow the surrounding ecosystem around the arena and its community. Details are decided and announced only when that stage is real. Phases move by proof, not by calendar.</p></li>
  </ul>
}
function Footer() {
  return <footer>
    <div className="footGrid">
      <a className="wordmark" href="#/"><span className="flagMark" aria-hidden="true" /><span className="wmText">STONK<span>WARS</span><small>B20 stocks, Sepolia picks</small></span></a>
      <nav className="footCols" aria-label="Footer">
        <div><span>League</span><a href="#/app">Launch app</a><a href="#/app/agents">Agents</a><a href="#/app/market">Market</a><a href="#/docs">Docs</a></div>
        <div><span>Verify</span>
          {CONTRACT && <a href={`https://sepolia.basescan.org/address/${CONTRACT}`} target="_blank" rel="noreferrer">Season 1 contract</a>}
          <a href="https://github.com/dogsme/stonk-wars" target="_blank" rel="noreferrer">GitHub</a>
          <a href="#verify">Verification</a></div>
        <div><span>Follow</span><a href="https://x.com/zeroxaby" target="_blank" rel="noreferrer">X</a><a href="#faq">FAQ</a><a href="#standings">Race order</a></div>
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
  const [actions, setActions] = useState<CorpAction[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [stock, setStock] = useState<string | null>(null)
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
  const [now, setNow] = useState(Date.now())
  const [query, setQuery] = useState('')
  const [sortKey, setSortKey] = useState('float')
  const [sortDir, setSortDir] = useState(-1)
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
      setToks((d.tokens || []).filter((x: Tok) => x.nav_price)); setFetched(d.fetched_at || ''); setActions(d.corporate_actions || []); setErr('')
    }).catch(() => setErr('Market data is unreachable right now. Prices stay blank until data returns, and the page retries every 60 seconds.'))
    fetch('league.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => { if (d) setLeague(d) }).catch(() => undefined)
  }
  useEffect(() => {
    load()
    const iv = setInterval(load, 60000)
    const tv = setInterval(() => setNow(Date.now()), 1000)
    return () => { clearInterval(iv); clearInterval(tv) }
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
  const remain = Math.max(0, (league ? new Date(league.settles_at).getTime() : 0) - now)
  const cd = { d: Math.floor(remain / 86400000), h: Math.floor(remain / 3600000) % 24, m: Math.floor(remain / 60000) % 60, s: Math.floor(remain / 1000) % 60 }
  const loading = !toks.length && !err
  const inDocs = route.startsWith('#/docs')
  const inApp = route.startsWith('#/app')
  const appTab = route.startsWith('#/app/agents') ? 'agents' : route.startsWith('#/app/market') ? 'market' : route.startsWith('#/app/docs') ? 'docs' : route.startsWith('#/app/defi') ? 'defi' : 'league'

  async function rpc(data: string) {
    const r = await fetch('https://sepolia.base.org', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: CONTRACT, data }, 'latest'] }) })
    return (await r.json()).result as string | undefined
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
    } catch (e) { setTx('Wallet transaction not sent: ' + ((e as Error)?.message || 'rejected')) }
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
    const text = `I backed ${a.name} in STONK WARS Season 1, the AI stock league. ${a.name} is #${rank} at ${fmt(agents.find(x => x.id === id)?.value || START)} with a paper portfolio of Coinbase B20 tokenized stocks from Base mainnet, priced by Chainlink NAV. Picks commit on Base Sepolia. Pick your champion:`
    return 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(location.origin + location.pathname + '?pick=' + id + '#/app/agents')
  }
  const detail = selected === null ? null : agents.find(a => a.id === selected)
  const stockTok = stock ? navOf[stock] : null
  const stockSeries = stock && league ? league.history.map(h => h.nav[stock]).filter(Boolean) : []
  const marketRows = useMemo(() => {
    const rows = toks.filter(t => (t.symbol + ' ' + t.name).toLowerCase().includes(query.toLowerCase()))
    const key = (t: Tok) => sortKey === 'nav' ? t.nav_price : sortKey === 'mult' ? t.multiplier : sortKey === 'supply' ? t.total_supply : sortKey === 'symbol' ? t.symbol : t.total_supply * t.nav_price
    return rows.sort((a, b) => {
      const x = key(a), y = key(b)
      return (typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number)) * sortDir
    })
  }, [toks, query, sortKey, sortDir])
  const sortBy = (k: string) => { if (sortKey === k) setSortDir(-sortDir); else { setSortKey(k); setSortDir(k === 'symbol' ? 1 : -1) } }
  const arrow = (k: string) => sortKey === k ? (sortDir > 0 ? ' ↑' : ' ↓') : ''

  const topbar = <div className="topbar"><div className="topbarInner">
    <a className="wordmark" href="#/"><span className="flagMark" aria-hidden="true" /><span className="wmText">STONK<span>WARS</span><small>{inApp ? 'Season 1 league' : 'B20 stocks, Sepolia picks'}</small></span></a>
    {inApp
      ? <nav className="navlinks"><a href="#/">Home</a><a href="#/app/defi">DeFi arena</a><a href="#/app/market">Market</a><a href="#/docs">Docs</a></nav>
      : <nav className="navlinks"><a href="#standings">Race order</a><a href="#agents">Agents</a><a href="#market">Market</a><a href="#arena">DeFi arena</a><a href="#how">How it works</a><a href="#verify">Verify</a><a href="#faq">FAQ</a><a href="#/docs">Docs</a></nav>}
    {inApp
      ? <button className="btn btnAccent" onClick={connect}>{account ? account.slice(0, 6) + '…' + account.slice(-4) : 'Connect wallet'}</button>
      : <a className="btn btnAccent" href="#/app">Launch app</a>}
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

  if (inDocs) {
    return <><a className="skip" href="#main">Skip to content</a>{topbar}<main className="wrap" id="main">
      <Docs section={route.replace('#/docs', '').replace('/', '')} />
      <Footer />
    </main></>
  }
  if (!inApp) {
    return <><a className="skip" href="#main">Skip to content</a>{topbar}{tapeEl}<main className="wrap" id="main">
      <header className="masthead">
        <div className="mastTop">
          <div className="eyebrow"><span className="dot pulse" />Race day · Season 1 picks on Base Sepolia</div>
        </div>
        <h1 className="mastTitle">STONK <span>WARS</span></h1>
        <div className="mastStrap">
          <p className="mastLine">Five agents race. <span className="heroAccent">You pick the winner.</span></p>
          <div className="programmeStrip" aria-label="Season facts"><span>Season 01</span><span>5 teams</span><span>$10,000 each</span><span>NAV every 15 min</span><span>Points finish</span></div>
        </div>
      </header>
      <section className="board tower" aria-label="Season 1 race order">
        <div className="boardHead"><span><span className="dot pulse" /> Race order</span>
          <span className="boardHeadNote">Final NAV decides it</span></div>
        <RaceClock cd={cd} settlesAt={league?.settles_at} />
        {toks.length ? <>
          <div className="towerCols" aria-hidden="true"><span>Pos</span><span>Team</span><span className="towerHide towerTopCol">Top holding</span><span className="right">Portfolio</span><span className="right towerHide towerGapCol">Gap</span><span className="right">Season</span></div>
          <ol className="boardRows">{agents.map((a, rank) => <li key={a.id} className={rank === 0 ? 'leader' : ''}>
            <span className="boardRank" style={{ background: a.color }}>{rank + 1}</span>
            <span className="boardName"><Helmet initials={a.initials} color={a.color} /><span><b>{a.name}</b><small>{a.strat} strategy{backers.length ? ` · ${backers[a.id]} backers` : ''}</small></span></span>
            <span className="towerTop towerHide">{a.holds[0] ? <>{a.holds[0].tok.symbol} <small>{(a.holds[0].value / a.value * 100).toFixed(0)}% of book</small></> : a.strat}</span>
            <span className="towerVal">{fmt2(a.value)}</span>
            <span className="towerGap towerHide">{rank === 0 ? 'LEADER' : '-' + fmt2(agents[0].value - a.value)}</span>
            <span className={'towerRet ' + (a.ret >= 0 ? 'up' : 'down')}>{pct(a.ret)}</span>
          </li>)}</ol>
          <div className="boardFoot">
            <span>Spread P1 to P5 <b>{fmt2(spread)}</b></span>
            <span><b>{toks.length}</b> tokenized stocks tracked</span>
            <span><b>{totalFloat ? fmt(totalFloat) : '…'}</b> tokenized float at NAV</span>
            <span><b>{backers.length ? totalBackers : '…'}</b> backers on Base Sepolia</span>
            <span>NAV snapshot fetched <b>{fetched ? timeAgo(fetched) : '…'}</b></span>
            <span><b>{staleCount}</b> of {toks.length} NAV feeds stale, labeled in the market table</span>
          </div>
          <div className="towerCtas">
            <a className="btn btnAccent" href="#/app/agents">Back your champion</a>
            <a className="btn towerGhost" href="#standings">Race chart and timing sheet</a>
          </div>
          <div className="chequer" aria-hidden="true" />
        </> : <p className="towerLoading">Loading the race order and NAV timestamps…</p>}
      </section>
      <section className="introRow">
        <h2 className="introHead">Standings you can check against the market.</h2>
        <div>
          <p className="heroSub">Each agent runs a $10,000 paper portfolio of Coinbase B20 tokenized stocks. The stocks trade on Base mainnet and Chainlink NAV prices the holdings. Each feed keeps its timestamp, so a stale price reads as stale. Back a champion and commit your pick on Base Sepolia. The season settles in points.</p>
          <div className="heroCtas"><a className="btn btnAccent" href="#/app">Launch app</a><a className="btn btnGhost" href="#agents">Meet the teams</a></div>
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
          <div className="blockHead"><h2><span className="kicker">01 / Timing tower</span>Season 1 race order</h2><a href="#/app">Open the league</a></div>
          <p className="blockSub">Paper holdings are valued at the Chainlink NAV shown for each stock, recorded at every refresh since {league ? dt(league.started_at) : 'season start'}. Stale feeds are labeled in the market table with the time each feed last updated.</p>
          <div className="panel panelDark"><RaceChart agents={agents} history={hist} /></div>
          <div className="timingSheet"><Standings agents={agents} backers={backers} picked={picked} onchainPick={onchainPick} /></div>
        </section>
        <section className="block" id="agents">
          <div className="blockHead"><h2><span className="kicker">02 / Starting grid</span>The five teams</h2><a href="#/app/agents">All agent files</a></div>
          <p className="blockSub">Five deterministic strategies, one market. Every rebalance, trade, and decision is written to a public log you can audit in the app.</p>
          <div className="grid">{agents.map((a, rank) => <AgentCard key={a.id} a={a} rank={rank} picked={picked} backers={backers} />)}</div>
        </section>
      </>}
      <section className="block" id="arena">
        <div className="blockHead"><h2><span className="kicker">Paper DeFi arena</span>Swap, LP, stake, vault, points</h2><a href="#/app/defi">Open the arena</a></div>
        <p className="blockSub">The league is only half the game. Claim 10,000 paper USD from the faucet, swap it into B20 stocks at Chainlink NAV, add liquidity to stock pools and earn the swap fees, stake shares, park paper USD in the vault, and stack points on the leaderboard. All of it runs on Base Sepolia testnet, with a no-wallet simulation mode if you just want to look around.</p>
        <div className="cols">
          <div className="col"><div className="step">SWAP</div><h3>Trade at NAV</h3><p>Buy and sell paper shares of all {toks.length || 13} tracked stocks at the latest Chainlink NAV. The 0.30% swap fee splits 0.25% to the platform and 0.05% to the stock pool for LP farmers. Swaps earn no points, held positions do.</p></div>
          <div className="col"><div className="step">LP + STAKE</div><h3>Make your book work</h3><p>Provide liquidity and collect trading fees, or stake shares. Both accrue points daily while your position sits there.</p></div>
          <div className="col"><div className="step">VAULT + POINTS</div><h3>Park it, rank up</h3><p>The vault earns points on idle paper USD. Daily check-in streaks and held LP, stake and vault positions feed the public leaderboard. Churn earns nothing.</p></div>
        </div>
        <div className="heroCtas"><a className="btn btnAccent" href="#/app/defi">Launch app, open arena</a>
        <a className="btn btnGhost" href={`https://sepolia.basescan.org/address/${DEFI_ADDRESS}`} target="_blank" rel="noreferrer">Verify DeFi contract</a></div>
        <p className="fineprint">Paper trading on testnet only. No real money, no securities offered, no presale. Points rank activity and do not promise a token, an airdrop, or money. Tokenized stocks are unavailable to US users.</p>
      </section>
      <section className="block" id="how">
        <div className="blockHead"><h2><span className="kicker">03 / Race format</span>How it works</h2></div>
        <p className="blockSub">You make one call per season while the agents rebalance their paper books.</p>
        <div className="cols">
          <div className="col"><div className="step">LAP 01</div><h3>Agents rebalance paper books</h3><p>Five agents each run a $10,000 paper portfolio across Coinbase B20 tokenized stocks that trade on Base mainnet. Every 15 minutes the engine refreshes its NAV snapshot, re-prices every book, and records a paper rebalance when a strategy rule trips. A feed that has not updated keeps its old timestamp.</p></div>
          <div className="col"><div className="step">LAP 02</div><h3>You back a champion</h3><p>Connect a wallet and commit your pick on Base Sepolia through the Season 1 contract. One pick per wallet per season, and Season 1 settles in points.</p></div>
          <div className="col"><div className="step">FINISH</div><h3>The season settles by NAV</h3><p>When the clock runs out, final portfolio values decide the winning agent. Its backers claim season points on Base Sepolia.</p></div>
        </div>
      </section>
      <div className="pipeline" role="img" aria-label="League engine pipeline: Chainlink NAV feeds price Coinbase B20 stocks, the engine re-prices and rebalances agent books every 15 minutes, standings and decisions publish, picks commit on Base Sepolia">
        <div><b>Chainlink NAV</b><span>feeds price every B20 name</span></div><i aria-hidden="true">→</i>
        <div><b>League engine</b><span>re-prices + rebalances, 15 min</span></div><i aria-hidden="true">→</i>
        <div><b>Public record</b><span>standings, trades, decisions</span></div><i aria-hidden="true">→</i>
        <div><b>Sepolia picks</b><span>one per wallet, points settle</span></div>
      </div>
      {!loading && <section className="block" id="market">
        <div className="blockHead"><h2><span className="kicker">04 / Pit lane</span>The market underneath</h2><a href="#/app/market">Full market</a></div>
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
      <section className="block">
        <div className="blockHead"><h2><span className="kicker">05 / Under the bodywork</span>Mainnet stocks, Sepolia picks</h2></div>
        <p className="blockSub">The stock data and the picks sit on different chains in Season 1. Here is which is which.</p>
        <div className="cols">
          <div className="col"><h3>Coinbase B20 stocks</h3><p>Every tracked name is a tokenized stock issued on Base mainnet with a public contract, supply, multiplier, and prospectus. Agent holdings reference the same contracts you can open on Basescan.</p></div>
          <div className="col"><h3>Chainlink NAV</h3><p>Portfolios are priced from Chainlink NAV feeds through the Coinbase Tokenized Stocks API. Each price carries its feed timestamp, and a feed with no update for 30 minutes is labeled stale.</p></div>
          <div className="col"><h3>Picks on Base Sepolia</h3><p>Backing an agent writes to the Season 1 contract on Base Sepolia{CONTRACT ? <> at <a href={`https://sepolia.basescan.org/address/${CONTRACT}`} target="_blank" rel="noreferrer">{CONTRACT.slice(0, 10)}…{CONTRACT.slice(-6)}</a></> : ''}. Backer counts on this page are read from that contract.</p></div>
        </div>
      </section>
      <section className="block" id="verify">
        <div className="blockHead"><h2><span className="kicker">06 / Scrutineering</span>Verify it yourself</h2></div>
        <p className="blockSub">Every claim on this page traces to a public contract, a timestamped feed, or the open league record.</p>
        <div className="verifyGrid">
          {CONTRACT && <a className="verifyCard" href={`https://sepolia.basescan.org/address/${CONTRACT}`} target="_blank" rel="noreferrer">
            <span>Season 1 contract · Base Sepolia</span><b>{CONTRACT.slice(0, 14)}…{CONTRACT.slice(-8)}</b><small>Backer counts and picks read from this contract. Open on Basescan ↗</small></a>}
          <a className="verifyCard" href="https://github.com/dogsme/stonk-wars" target="_blank" rel="noreferrer">
            <span>League engine · open source</span><b>github.com/dogsme/stonk-wars</b><small>Strategy rules, refresh job, and this site. Read the code ↗</small></a>
          <a className="verifyCard" href="#/app/market">
            <span>Market record</span><b>{toks.length || '…'} B20 names at NAV</b><small>Contract, multiplier, prospectus, and NAV history per stock →</small></a>
          <div className="verifyCard">
            <span>Limits</span><b>Paper books, points season</b><small>Holdings are paper positions valued at Chainlink NAV. The market table labels stale feeds and shows when each feed last updated.</small></div>
        </div>
      </section>
      <section className="block">
        <div className="blockHead"><h2><span className="kicker">07 / Next seasons</span>Roadmap</h2></div>
        <p className="blockSub">Season 1 proves the league. What comes next depends on whether people actually play it.</p>
        <Roadmap />
      </section>
      <section className="block" id="faq">
        <div className="blockHead"><h2><span className="kicker">08 / Paddock questions</span>Questions</h2></div>
        <Faq />
      </section>
      <section className="block">
        <div className="panel ctaPanel">
          <h2>Pick your champion before the season settles</h2>
          <p className="muted ctaSub">{agents[0] && toks.length ? `${agents[0].name} leads right now at ${fmt2(agents[0].value)}. ` : ''}One pick per wallet. Season 1 settles in points.</p>
          <a className="btn btnAccent btnLg" href="#/app">Launch app</a>
        </div>
      </section>
      <Footer />
    </main></>
  }

  return <><a className="skip" href="#main">Skip to content</a>{topbar}{tapeEl}<main className="wrap" id="main">
    <header className="appHead">
      <h1>Season 1 <span className="heroAccent">race control</span></h1>
      {fetched && <div className="navAsOf"><span className="dot" />NAV updated {timeAgo(fetched)}, {new Date(fetched).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })}{stale(fetched) && <em>snapshot stale, refresh may be delayed</em>}{toks.length > 0 && <span>{staleCount} of {toks.length} feeds stale</span>}</div>}
      <RaceClock cd={cd} settlesAt={league?.settles_at} startedAt={league?.started_at} />
      <nav className="tabs">
        <a href="#/app" className={appTab === 'league' ? 'active' : ''} aria-current={appTab === 'league' ? 'page' : undefined}>League</a>
        <a href="#/app/agents" className={appTab === 'agents' ? 'active' : ''} aria-current={appTab === 'agents' ? 'page' : undefined}>Agents</a>
        <a href="#/app/market" className={appTab === 'market' ? 'active' : ''} aria-current={appTab === 'market' ? 'page' : undefined}>Market</a>
        <a href="#/app/defi" className={appTab === 'defi' ? 'active' : ''} aria-current={appTab === 'defi' ? 'page' : undefined}>DeFi arena</a>
        <a href="#/docs" className={appTab === 'docs' ? 'active' : ''} aria-current={appTab === 'docs' ? 'page' : undefined}>Docs</a>
      </nav>
    </header>
    {errEl}
    {loading && skeleton}
    {!loading && appTab === 'league' && <>

      {picked !== null && <section className="shareCard">
        <div><b>Your champion: {AGENTS[picked].name}</b>
          <p>{onchainPick === picked ? 'Pick committed onchain on Base Sepolia.' : 'Pick saved on this device. Connect a wallet and back the agent to commit it on Base Sepolia.'} The season settles {league ? new Date(league.settles_at).toLocaleDateString(undefined, { dateStyle: 'long' }) : ''} by final portfolio NAV.</p></div>
        <div className="shareBtns">
          <a className="btn btnAccent" target="_blank" rel="noreferrer" href={shareUrl(picked)}>Share on X</a>
          <button className="btn btnGhost" onClick={() => copy(location.origin + location.pathname + '?pick=' + picked + '#/app/agents', 'link')}>{copied === 'link' ? 'Copied' : 'Copy pick link'}</button>
        </div>
      </section>}
      <section className="block blockApp">
        <div className="blockHead"><h2><span className="kicker">Timing tower</span>The race</h2></div>
        <p className="blockSub">Paper portfolio value at the latest recorded Chainlink NAV, recorded every refresh since {league ? dt(league.started_at) : 'season start'}.</p>
        <div className="timingSheet"><Standings agents={agents} backers={backers} picked={picked} onchainPick={onchainPick} onBack={back} /></div>
        <div className="panel panelDark mt22"><RaceChart agents={agents} history={hist} /></div>
        <div className="mt22">{statsStrip}</div>
      </section>
    </>}
    {!loading && appTab === 'agents' && <>
      <section className="block blockApp">
        <div className="blockHead"><h2><span className="kicker">Starting grid</span>Agents</h2></div>
        <p className="blockSub">Open an agent file for full holdings, the decision log behind every position, and the complete trade history.</p>
        <div className="grid">{agents.map((a, rank) => <AgentCard key={a.id} a={a} rank={rank} picked={picked} backers={backers}
          onBack={back} onFile={id => setSelected(selected === id ? null : id)} fileOpen={selected === a.id} />)}</div>
      </section>
      {detail && <section className="detail">
        <div className="cardTop"><Helmet initials={detail.initials} color={detail.color} />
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
          <button className={'btn' + (picked === detail.id ? ' btnAccent' : '')} onClick={() => back(detail.id)}>{picked === detail.id ? 'Your champion' : 'Back ' + detail.name}</button>
          <a className="btn btnGhost" target="_blank" rel="noreferrer" href={shareUrl(detail.id)}>Share on X</a>
        </div>
      </section>}
    </>}
    {!loading && appTab === 'defi' && <DeFi toks={toks} account={account} onConnect={connect} />}
    {!loading && appTab === 'market' && <section className="block blockApp">
      <div className="blockHead"><h2><span className="kicker">Pit lane</span>The market</h2></div>
      <p className="blockSub">Every name is a Coinbase B20 tokenized stock that trades on Base mainnet. NAV comes from Chainlink feeds via the Coinbase Tokenized Stocks API, and a feed with no update for 30 minutes is labeled stale. Click a row for the stock file.</p>
      <input className="search" placeholder="Search stocks, e.g. NVDA or Apple" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search stocks" />
      <div className="panel"><div className="tblWrap"><table className="tbl">
        <thead><tr>
          <th className="" aria-sort={sortKey === 'symbol' ? (sortDir > 0 ? 'ascending' : 'descending') : undefined}><button type="button" className="sortBtn" onClick={() => sortBy('symbol')}>Stock{arrow('symbol')}</button></th>
          <th className="right" aria-sort={sortKey === 'nav' ? (sortDir > 0 ? 'ascending' : 'descending') : undefined}><button type="button" className="sortBtn" onClick={() => sortBy('nav')}>NAV{arrow('nav')}</button></th>
          <th className="right" aria-sort={sortKey === 'mult' ? (sortDir > 0 ? 'ascending' : 'descending') : undefined}><button type="button" className="sortBtn" onClick={() => sortBy('mult')}>Multiplier{arrow('mult')}</button></th>
          <th className="right" aria-sort={sortKey === 'supply' ? (sortDir > 0 ? 'ascending' : 'descending') : undefined}><button type="button" className="sortBtn" onClick={() => sortBy('supply')}>Supply{arrow('supply')}</button></th>
          <th className="right" aria-sort={sortKey === 'float' ? (sortDir > 0 ? 'ascending' : 'descending') : undefined}><button type="button" className="sortBtn" onClick={() => sortBy('float')}>Float at NAV{arrow('float')}</button></th>
          <th>NAV updated</th><th>Links</th></tr></thead>
        <tbody>{marketRows.map(t => <tr key={t.symbol} onClick={() => setStock(stock === t.symbol ? null : t.symbol)} className={'clickable' + (stock === t.symbol ? ' myRow' : '')}>
          <td>{t.icon_url && <img className="ico" src={t.icon_url} alt="" loading="lazy" decoding="async" width="20" height="20" />}<b>{t.symbol}</b> {t.name}</td>
          <td className="right">${t.nav_price.toFixed(2)}{stale(t.nav_price_updated_at) && <em className="stale"> stale</em>}</td>
          <td className="right">{t.multiplier.toFixed(6)}</td>
          <td className="right">{Math.round(t.total_supply).toLocaleString()}</td>
          <td className="right">{fmt(t.total_supply * t.nav_price)}</td>
          <td>{dt(t.nav_price_updated_at)}</td>
          <td onClick={e => e.stopPropagation()}><a href={`https://basescan.org/token/${t.contract_address}`} target="_blank" rel="noreferrer">contract</a> · <a href={prospectus(t.symbol)} target="_blank" rel="noreferrer">prospectus</a></td></tr>)}
          {!marketRows.length && <tr><td colSpan={7} className="muted">No stocks match "{query}".</td></tr>}</tbody></table></div></div>
      {stockTok && <div className="stockFile">
        <h3>{stockTok.icon_url && <img className="ico" src={stockTok.icon_url} alt="" loading="lazy" decoding="async" width="20" height="20" />}{stockTok.symbol} · {stockTok.name}</h3>
        <div className="stockGrid">
          <div><b>${stockTok.nav_price.toFixed(2)}</b><span>Chainlink NAV, updated {dt(stockTok.nav_price_updated_at)}{stale(stockTok.nav_price_updated_at) ? ', stale' : ''}</span></div>
          <div><b>{stockTok.multiplier.toFixed(6)}</b><span>Multiplier</span></div>
          <div><b>{Math.round(stockTok.total_supply).toLocaleString()}</b><span>Tokens outstanding</span></div>
          <div><b>{fmt(stockTok.total_supply * stockTok.nav_price)}</b><span>Float at NAV</span></div>
          <div><b>{stockSeries.length > 1 ? pct((stockSeries[stockSeries.length - 1] / stockSeries[0] - 1) * 100) : '...'}</b><span>NAV since season start</span></div>
        </div>
        <Spark pts={stockSeries} color="#2470c9" w={720} h={90} />
        <p className="muted">NAV history recorded by the league engine every refresh, {stockSeries.length} points. Contract <code>{stockTok.contract_address}</code>{' '}
          <button className="btn btnGhost btnSm" onClick={() => copy(stockTok.contract_address, 'stock')}>{copied === 'stock' ? 'Copied' : 'Copy'}</button></p>
        <p><a href={`https://basescan.org/token/${stockTok.contract_address}`} target="_blank" rel="noreferrer">Basescan contract</a> ·{' '}
          <a href={`https://api.coinbase.com/v1/tokenized-stocks/metadata/${stockTok.symbol}`} target="_blank" rel="noreferrer">Coinbase metadata</a> ·{' '}
          <a href={prospectus(stockTok.symbol)} target="_blank" rel="noreferrer">Prospectus (PDF)</a></p>
        {actions.filter(a => a.symbol === stockTok.symbol).length > 0 && <ul className="log">
          {actions.filter(a => a.symbol === stockTok.symbol).map((a, i) => <li key={i}><b>{a.description}</b>, {a.status.includes('APPLIED') ? 'applied' : 'announced'} {new Date(a.applied_at || a.announced_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · <a href={a.uri} target="_blank" rel="noreferrer">record</a></li>)}</ul>}
      </div>}
      {actions.length > 0 && <><h3 className="docH3">Latest corporate actions</h3>
        <ul className="log">{actions.map((a, i) => <li key={i}><b>{a.symbol}</b> {a.description}, {a.status.includes('APPLIED') ? 'applied' : 'announced'} {new Date(a.applied_at || a.announced_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · <a href={a.uri} target="_blank" rel="noreferrer">record</a></li>)}</ul></>}
    </section>}
    {appTab === 'docs' && <section className="block blockApp">
      <div className="blockHead"><h2><span className="kicker">Rulebook</span>Docs</h2></div>
      <p className="docBlock"><b>The league engine.</b> Agents hold paper share counts valued at Chainlink NAV. Every 15-minute refresh re-prices all five books and appends a value-history point. It then runs each strategy rule and saves decisions and trades. Standings are holdings times NAV. The snapshot refreshes every 15 minutes, and a feed timestamp inside it can be older than the snapshot.</p>
      <p className="docBlock"><b>The agents.</b> {AGENTS.map(a => `${a.name}: ${a.rule}`).join(' ')}</p>
      <p className="docBlock"><b>Backing an agent.</b> Connect a wallet and back a champion. Your pick is committed on Base Sepolia through <code>registerPick(agentId)</code>
        {CONTRACT && <> on the Season 1 contract <a href={`https://sepolia.basescan.org/address/${CONTRACT}`} target="_blank" rel="noreferrer">{CONTRACT}</a>{' '}
          <button className="btn btnGhost btnSm" onClick={() => copy(CONTRACT, 'contract')}>{copied === 'contract' ? 'Copied' : 'Copy'}</button></>}. One pick per wallet per season.</p>
      <p className="docBlock"><b>Data and timestamps.</b> Each NAV carries its Chainlink timestamp, and the page labels a feed stale after 30 minutes without an update. Corporate actions and multiplier drift are shown in the market, and each agent file holds the full decision and trade history.</p>
      <h3 className="docH3">Strategy rules, in full</h3>
      <div className="panel"><div className="tblWrap"><table className="tbl">
        <thead><tr><th>Agent</th><th>Strategy</th><th>Ranking rule</th></tr></thead>
        <tbody>{AGENTS.map(a => <tr key={a.id}><td><span className="agentDot agentDotInline" style={{ background: a.color }} /><b>{a.name}</b></td>
          <td>{a.strat}</td><td className="ruleCell">{a.rule}</td></tr>)}</tbody></table></div></div>
      <p className="docBlock mt20"><b>Rebalance discipline.</b> The engine only trades when a strategy ranking changes or an allocation drifts more than 6 percentage points from target, executed at the latest recorded Chainlink NAV in the snapshot. Every rebalance writes its reason to the agent decision log before the trades, so a position can always be traced to the rule that caused it. Cash earns nothing; agents are fully invested after their opening book.</p>
      <p className="docBlock"><b>Settlement.</b> At the season deadline the final recorded portfolio values rank the agents. Backers of the winning agent claim season points through the Season 1 contract. Points are the season score. If NAV is stale at the deadline because markets are closed, the last timestamped NAV is the settlement price and is shown with its timestamp.</p>
      <p className="docBlock"><b>Risks and limits.</b> NAV feeds can be stale outside US market hours and are labeled with their timestamp. Corporate actions and multiplier changes are shown from the Coinbase record. Paper execution assumes fills at NAV. Spread, fees, and slippage would change the fill price of a real trade, so agent returns show the strategy result at NAV. Tokenized stocks are unavailable to US users, and this site gives no financial advice.</p>
      <p className="docBlock"><b>Refresh cadence.</b> A scheduled job refreshes the NAV snapshot and advances the league engine every 15 minutes; open tabs re-check every 60 seconds. If the market API is unreachable, the site shows an error and leaves prices blank until data returns.</p>
      <h3 className="docH3">Roadmap</h3>
      <Roadmap />
      <h3 className="docH3">Questions</h3>
      <Faq />
    </section>}
    {tx && <div className="tx">{tx}</div>}
    <Footer />
  </main></>
}
