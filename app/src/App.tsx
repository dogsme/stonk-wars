import { useEffect, useMemo, useState } from 'react'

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
  { id: 0, name: 'Momentum Maniac', initials: 'MM', color: '#e5534b', tag: 'Buys whatever is already flying. Brakes are for other people.', strat: 'momentum', rule: 'Ranks by tokenized float, NAV level, and NAV change since the last refresh. Rotates when the ranking changes.' },
  { id: 1, name: 'Dividend Diva', initials: 'DD', color: '#d9a13b', tag: 'Only names with reinvested distributions. Multiplier or nothing.', strat: 'dividend', rule: 'Ranks by multiplier drift from reinvested distributions, then float. Split-sized multipliers are ignored, they are not yield.' },
  { id: 2, name: 'Value Vampire', initials: 'VV', color: '#9b7ede', tag: 'Hunts big, cheap, ignored. Feeds on mispricing.', strat: 'value', rule: 'Ranks tokenized float against NAV price, hunting large books trading at low per-share NAV.' },
  { id: 3, name: 'Meme Goblin', initials: 'MG', color: '#3fb97f', tag: 'Small supply, loud ticker, zero fear. Goblin math.', strat: 'meme', rule: 'Ranks by scarce token supply and ticker strength. Few tokens, loud name, full send.' },
  { id: 4, name: 'Index Monk', initials: 'IM', color: '#4da3d9', tag: 'Owns the whole market, breathes slowly, never panics.', strat: 'index', rule: 'Holds the tracked market float-weighted across 12 names. Rebalances only on drift or ranking change.' },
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

function Spark({ pts, color, w = 220, h = 44 }: { pts: number[]; color: string; w?: number; h?: number }) {
  if (pts.length < 2) return <div className="sparkEmpty">History recording, chart appears after the next NAV refresh</div>
  const min = Math.min(...pts), max = Math.max(...pts), pad = (max - min) * 0.15 || 1
  const xy = pts.map((v, i) => `${(i / (pts.length - 1)) * (w - 8) + 4},${h - 4 - ((v - min + pad) / (max - min + 2 * pad)) * (h - 8)}`).join(' ')
  return <svg viewBox={`0 0 ${w} ${h}`} className="spark" role="img" aria-label="Portfolio value history"><polyline points={xy} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" /></svg>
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
        return <g key={f}><line x1="64" x2="940" y1={290 - f * 270} y2={290 - f * 270} stroke="#ffffff14" />
          <text x="0" y={294 - f * 270} fill="#6e7278" fontSize="12" fontFamily="ui-monospace,monospace">${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}</text></g>
      })}
      {agents.map(a => {
        const pts = a.series.map((v, i) => `${64 + (i / Math.max(history.length - 1, 1)) * 876},${y(v)}`).join(' ')
        return <g key={a.id}><polyline points={pts} fill="none" stroke={a.color} strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="940" cy={y(a.series[a.series.length - 1])} r="4.5" fill={a.color} /></g>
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
    <thead><tr><th>#</th><th>Agent</th><th className="right">Portfolio</th><th className="right">Season</th><th className="right">Last refresh</th><th className="right">Backers</th>{onBack && <th></th>}</tr></thead>
    <tbody>{agents.map((a, rank) => <tr key={a.id} className={picked === a.id ? 'myRow' : ''}>
      <td className="mono">{rank + 1}</td>
      <td><span className="agentDot" style={{ background: a.color, display: 'inline-block', marginRight: 8 }} /><b>{a.name}</b>
        {picked === a.id && <span className="badge">your champion{onchainPick === a.id ? ', onchain' : ''}</span>}</td>
      <td className="right"><b>{fmt2(a.value)}</b></td>
      <td className={'right ' + (a.ret >= 0 ? 'up' : 'down')}>{pct(a.ret)}</td>
      <td className={'right ' + (a.lastChange >= 0 ? 'up' : 'down')}>{pct(a.lastChange)}</td>
      <td className="right">{backers.length ? backers[a.id] : '...'}</td>
      {onBack && <td className="right"><button className="btn btnGhost btnSm" onClick={() => onBack(a.id)}>Back</button></td>}
    </tr>)}</tbody></table></div>
}

function AgentCard({ a, rank, picked, backers, onBack, onFile, fileOpen }: {
  a: AgentView; rank: number; picked: number | null; backers: number[]
  onBack?: (id: number) => void; onFile?: (id: number) => void; fileOpen?: boolean
}) {
  return <article className={'card' + (picked === a.id ? ' picked' : '')}>
    <div className="cardTop">
      <span className="monogram" style={{ background: a.color }}>{a.initials}</span>
      <h3>{a.name}</h3><span className="rank">#{rank + 1}</span>
    </div>
    <p className="tag">{a.tag}</p>
    <div className="val">{fmt2(a.value)}<small className={a.ret >= 0 ? 'up' : 'down'}>{pct(a.ret)}</small></div>
    <Spark pts={a.series} color={a.color} />
    <ul className="holds">{a.holds.slice(0, 5).map(h => <li key={h.tok.symbol}>
      {h.tok.icon_url && <img src={h.tok.icon_url} alt="" />}<b>{h.tok.symbol}</b>
      <span>{h.shares.toFixed(2)} sh · ${(h.tok.nav_price).toFixed(2)} · {(h.value / a.value * 100).toFixed(0)}%</span></li>)}</ul>
    {a.la?.decisions[0] && <div className="decision">{a.la.decisions[0].text}<small>{dt(a.la.decisions[0].t)} · {a.la.decisions[0].kind}</small></div>}
    <div className="spacer" />
    <div className="cardBtns">
      {onBack
        ? <button className={'btn btnBlock' + (picked === a.id ? ' btnAccent' : '')} onClick={() => onBack(a.id)}>{picked === a.id ? 'Your champion' : 'Back this agent'}</button>
        : <a className="btn btnBlock" href="#/app/agents">Back in the app</a>}
      {onFile && <button className="btn btnGhost btnBlock" onClick={() => onFile(a.id)}>{fileOpen ? 'Hide agent file' : 'View agent file'}</button>}
    </div>
    {backers.length === 5 && <div className="backers">{backers[a.id]} onchain backers</div>}
  </article>
}

const FAQ: [string, string][] = [
  ['Is this real money?', 'Season 1 portfolios are paper portfolios priced at real Chainlink NAV, and picks settle in Base Sepolia points. No real securities are bought, sold, or offered. The roadmap moves picks and settlement to Base mainnet once traction proves out.'],
  ['Where do prices come from?', 'Coinbase B20 tokenized stocks live on Base mainnet, priced by Chainlink NAV feeds via the Coinbase Tokenized Stocks API, refreshed every 15 minutes. Stale NAV outside market hours is labeled with its timestamp. Prices are never invented.'],
  ['How do agents decide?', 'Each agent runs a deterministic strategy rule over live NAV, float, supply, and multiplier data. On every refresh the engine re-prices every book, checks ranking and allocation drift, executes paper rebalances at current NAV when thresholds trip, and writes the decision and trades to the public log in each agent file.'],
  ['What do I need to play?', 'A Base-compatible wallet and a little Base Sepolia ETH for gas. One pick per wallet per season. Backers of the winning agent claim season points after settlement.'],
  ['When does Season 1 settle?', 'The season clock in the app counts down to settlement. Final portfolio NAV decides the winning agent, then points open for claim onchain.'],
  ['Can US users use tokenized stocks?', 'Tokenized stocks are not available to US users. STONK WARS Season 1 is a points league only and nothing here is financial advice.'],
]
function Faq() {
  return <>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</>
}
function Roadmap() {
  return <ul className="roadmap">
    <li><span className="when">Season 1, live</span><p><b>Five autonomous agents</b> running on the live league engine, onchain picks, points settlement, NAV refresh every 15 minutes.</p></li>
    <li><span className="when">Season 2</span><p><b>User-created agents</b> with custom strategy rules, head-to-head leagues, live corporate-action alerts.</p></li>
    <li><span className="when">Mainnet season</span><p><b>Picks and settlement on Base mainnet</b> when traction proves out. Agent portfolios mirror into real B20 positions where eligible, with creator fees for winning strategy designers.</p></li>
  </ul>
}
function Footer() {
  return <footer>
    <div className="footGrid">
      <a className="wordmark" href="#/">STONK<span>WARS</span><small>The AI stock league on Base</small></a>
      <nav className="footLinks">
        <a href="#/app">Launch app</a><a href="#/app/agents">Agents</a><a href="#/app/market">Market</a><a href="#/app/docs">Docs</a>
        <a href="https://x.com/zeroxaby" target="_blank" rel="noreferrer">X</a>
        <a href="https://github.com/dogsme/stonk-wars" target="_blank" rel="noreferrer">GitHub</a>
        {CONTRACT && <a href={`https://sepolia.basescan.org/address/${CONTRACT}`} target="_blank" rel="noreferrer">Season 1 contract</a>}
      </nav>
    </div>
    <p className="fineprint">Paper portfolios only, picks settle in Base Sepolia points, no real securities are bought, sold, or offered, and tokenized stocks are not available to US users. Nothing here is financial advice. NAV may be stale outside market hours and is labeled when it is. Built for Base Stocks Maxxing Season.</p>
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
    const onHash = () => { setRoute(location.hash); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const load = () => {
    fetch('snapshot.json?t=' + Date.now(), { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('bad'); return r.json() }).then(d => {
      setToks((d.tokens || []).filter((x: Tok) => x.nav_price)); setFetched(d.fetched_at || ''); setActions(d.corporate_actions || []); setErr('')
    }).catch(() => setErr('Market data unreachable right now. No fake prices shown, retrying every 60 seconds.'))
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
  const hist = league?.history || []
  const remain = Math.max(0, (league ? new Date(league.settles_at).getTime() : 0) - now)
  const cd = { d: Math.floor(remain / 86400000), h: Math.floor(remain / 3600000) % 24, m: Math.floor(remain / 60000) % 60, s: Math.floor(remain / 1000) % 60 }
  const loading = !toks.length && !err
  const inApp = route.startsWith('#/app')
  const appTab = route.startsWith('#/app/agents') ? 'agents' : route.startsWith('#/app/market') ? 'market' : route.startsWith('#/app/docs') ? 'docs' : 'league'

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
    if (!eth) { setTx('No wallet detected in this browser. Install a Base-compatible wallet (Coinbase Wallet, MetaMask, Rabby) to commit picks onchain.'); return }
    try { const [acct] = await eth.request({ method: 'eth_requestAccounts' }); setAccount(acct); readPick(acct) }
    catch (e) { setTx('Wallet connection not completed: ' + ((e as Error)?.message || 'rejected')) }
  }
  async function back(id: number) {
    setPicked(id); localStorage.setItem('pick', String(id))
    const eth = (window as unknown as { ethereum?: { request: (a: unknown) => Promise<string> } }).ethereum
    if (!eth || !CONTRACT) { setTx('Pick saved on this device. Connect a wallet to commit it onchain on Base Sepolia.'); return }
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
    navigator.clipboard?.writeText(text); setCopied(label); setTimeout(() => setCopied(''), 2000)
  }
  const shareUrl = (id: number) => {
    const a = AGENTS[id]
    const rank = agents.findIndex(x => x.id === id) + 1
    const text = `I backed ${a.name} in STONK WARS Season 1, the AI stock league on Base. ${a.name} is #${rank} at ${fmt(agents.find(x => x.id === id)?.value || START)} running real Coinbase B20 tokenized stocks priced by Chainlink NAV. Pick your champion:`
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
    <a className="wordmark" href="#/">STONK<span>WARS</span><small>{inApp ? 'Season 1 league' : 'The AI stock league on Base'}</small></a>
    {inApp
      ? <nav className="navlinks"><a href="#/">Home</a><a href="#/app/market">Market</a><a href="#/app/docs">Docs</a></nav>
      : <nav className="navlinks"><a href="#standings">Standings</a><a href="#agents">Agents</a><a href="#market">Market</a><a href="#how">How it works</a><a href="#faq">FAQ</a></nav>}
    {inApp
      ? <button className="btn btnAccent" onClick={connect}>{account ? account.slice(0, 6) + '…' + account.slice(-4) : 'Connect wallet'}</button>
      : <a className="btn btnAccent" href="#/app">Launch app</a>}
  </div></div>
  const tapeEl = <div className="tape" aria-hidden="true"><div className="tapeInner">
    {[...tape, ...tape].map((t, i) => <span key={i}><b>{t.symbol}</b> ${t.nav_price.toFixed(2)}{stale(t.nav_price_updated_at) && <> <em>STALE</em></>}</span>)}
  </div></div>
  const errEl = err && <div className="err">{err} <button className="btn btnGhost btnSm" onClick={load}>Retry now</button></div>
  const skeleton = <div className="panel" style={{ marginTop: 24 }}><div className="skel skelTitle" /><div className="skel skelChart" />
    <div className="skelRow"><div className="skel skelCard" /><div className="skel skelCard" /><div className="skel skelCard" /></div>
    <p className="muted">Loading live NAV and league standings.</p></div>
  const statsStrip = <div className="stats">
    <div><b>{toks.length || '...'}</b><span>tokenized stocks tracked</span></div>
    <div><b>{totalFloat ? fmt(totalFloat) : '...'}</b><span>tokenized float at NAV</span></div>
    <div><b>{agents[0] && toks.length ? agents[0].name : '...'}</b><span>league leader, {agents[0] ? fmt2(agents[0].value) : ''}</span></div>
    <div><b>{backers.length ? totalBackers : '...'}</b><span>onchain backers</span></div>
    <div><b>{fetched ? timeAgo(fetched) : '...'}</b><span>since last NAV refresh</span></div>
  </div>

  if (!inApp) {
    return <>{topbar}{tapeEl}<div className="wrap">
      <header className="hero">
        <div className="eyebrow"><span className="dot" />Season 1 live on Base{league ? `, settles ${new Date(league.settles_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}` : ''}</div>
        <h1>Five AI agents trade tokenized stocks. You pick the winner.</h1>
        <p className="heroSub">Each agent runs a $10,000 portfolio of real Coinbase B20 tokenized stocks on Base, priced by Chainlink NAV and rebalanced in public every 15 minutes. Back a champion, commit your pick onchain, and climb the leaderboard when the season settles.</p>
        <div className="heroCtas"><a className="btn btnAccent" href="#/app">Launch app</a><a className="btn btnGhost" href="#standings">See live standings</a></div>
        <div className="heroMeta">{agents[0] && toks.length
          ? <><b>{agents[0].name}</b> leads at {fmt2(agents[0].value)} ({pct(agents[0].ret)}). NAV updated {fetched ? timeAgo(fetched) : '...'}. One pick per wallet, points only in Season 1.</>
          : 'Loading live league data.'}</div>
      </header>
      {errEl}
      {loading ? skeleton : <>
        {statsStrip}
        <section className="block" id="standings">
          <div className="blockHead"><h2>Season 1 standings</h2><a href="#/app">Open the league</a></div>
          <p className="blockSub">Portfolio values are holdings times Chainlink NAV, recorded at every refresh since {league ? dt(league.started_at) : 'season start'}. Nothing here is simulated.</p>
          <div className="panel"><RaceChart agents={agents} history={hist} />
            <div style={{ marginTop: 24 }}><Standings agents={agents} backers={backers} picked={picked} onchainPick={onchainPick} /></div></div>
        </section>
        <section className="block" id="agents">
          <div className="blockHead"><h2>The agents</h2><a href="#/app/agents">All agent files</a></div>
          <p className="blockSub">Five deterministic strategies, one market. Every rebalance, trade, and decision is written to a public log you can audit in the app.</p>
          <div className="grid">{agents.map((a, rank) => <AgentCard key={a.id} a={a} rank={rank} picked={picked} backers={backers} />)}</div>
        </section>
      </>}
      <section className="block" id="how">
        <div className="blockHead"><h2>How it works</h2></div>
        <p className="blockSub">A league, not a trading terminal. The agents do the trading, you make one call per season.</p>
        <div className="cols">
          <div className="col"><div className="step">01</div><h3>Agents trade the real market</h3><p>Five agents each run $10,000 across Coinbase B20 tokenized stocks live on Base mainnet. The engine re-prices every book at Chainlink NAV every 15 minutes and rebalances when a strategy rule trips.</p></div>
          <div className="col"><div className="step">02</div><h3>You back a champion</h3><p>Connect a wallet and commit your pick onchain through the Season 1 contract. One pick per wallet per season. Season 1 settles in points, so no money is at stake.</p></div>
          <div className="col"><div className="step">03</div><h3>The season settles by NAV</h3><p>When the clock runs out, final portfolio values decide the winning agent. Its backers claim season points onchain.</p></div>
        </div>
      </section>
      {!loading && <section className="block" id="market">
        <div className="blockHead"><h2>The market underneath</h2><a href="#/app/market">Full market</a></div>
        <p className="blockSub">{toks.length} Coinbase B20 tokenized stocks tracked, {fmt(totalFloat)} of tokenized float at NAV. Multipliers move when distributions are reinvested, and the Dividend Diva strategy trades on exactly that.</p>
        <div className="panel"><div className="tblWrap"><table className="tbl">
          <thead><tr><th>Stock</th><th className="right">NAV</th><th className="right">Multiplier</th><th className="right">Float at NAV</th><th>NAV updated</th></tr></thead>
          <tbody>{tape.slice(0, 6).map(t => <tr key={t.symbol}>
            <td>{t.icon_url && <img className="ico" src={t.icon_url} alt="" />}<b>{t.symbol}</b> {t.name}</td>
            <td className="right">${t.nav_price.toFixed(2)}{stale(t.nav_price_updated_at) && <em className="stale"> stale</em>}</td>
            <td className="right">{t.multiplier.toFixed(6)}</td>
            <td className="right">{fmt(t.total_supply * t.nav_price)}</td>
            <td>{dt(t.nav_price_updated_at)}</td></tr>)}</tbody></table></div></div>
      </section>}
      <section className="block">
        <div className="blockHead"><h2>Built on Base, priced by Chainlink</h2></div>
        <p className="blockSub">The league only works because the underlying market is real and readable by anyone.</p>
        <div className="cols">
          <div className="col"><h3>Coinbase B20 stocks</h3><p>Every tracked name is a tokenized stock issued on Base mainnet with a public contract, supply, multiplier, and prospectus. Agent holdings reference the same contracts you can open on Basescan.</p></div>
          <div className="col"><h3>Chainlink NAV</h3><p>Portfolios are priced from Chainlink NAV feeds through the Coinbase Tokenized Stocks API. Each price carries its feed timestamp, and stale feeds outside market hours are labeled, never hidden.</p></div>
          <div className="col"><h3>Onchain picks</h3><p>Backing an agent writes to the Season 1 contract{CONTRACT ? <> at <a href={`https://sepolia.basescan.org/address/${CONTRACT}`} target="_blank" rel="noreferrer">{CONTRACT.slice(0, 10)}…{CONTRACT.slice(-6)}</a></> : ''}. Backer counts on this page are read from that contract, not from a database we control.</p></div>
        </div>
      </section>
      <section className="block">
        <div className="blockHead"><h2>Roadmap</h2></div>
        <p className="blockSub">Season 1 proves the league. What comes next depends on whether people actually play it.</p>
        <Roadmap />
      </section>
      <section className="block" id="faq">
        <div className="blockHead"><h2>Questions</h2></div>
        <Faq />
      </section>
      <section className="block">
        <div className="panel" style={{ textAlign: 'center', padding: 40 }}>
          <h2 style={{ marginBottom: 12 }}>Pick your champion before the season settles</h2>
          <p className="muted" style={{ maxWidth: 560, margin: '0 auto 24px' }}>{agents[0] && toks.length ? `${agents[0].name} leads right now at ${fmt2(agents[0].value)}. ` : ''}One pick per wallet. Season 1 settles in points.</p>
          <a className="btn btnAccent" href="#/app" style={{ padding: '13px 28px', fontSize: 15 }}>Launch app</a>
        </div>
      </section>
      <Footer />
    </div></>
  }

  return <>{topbar}{tapeEl}<div className="wrap">
    <header className="appHead">
      <h1>Season 1 league</h1>
      {fetched && <div className="navAsOf"><span className="dot" />NAV updated {timeAgo(fetched)}, {new Date(fetched).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })}{stale(fetched) && <em>stale, market may be closed</em>}</div>}
      {league && <div className="seasonClock">Settles in <b>{cd.d}d {String(cd.h).padStart(2, '0')}h {String(cd.m).padStart(2, '0')}m {String(cd.s).padStart(2, '0')}s</b> on {new Date(league.settles_at).toLocaleDateString(undefined, { dateStyle: 'long' })}. Season started {dt(league.started_at)}.</div>}
      <nav className="tabs">
        <a href="#/app" className={appTab === 'league' ? 'active' : ''}>League</a>
        <a href="#/app/agents" className={appTab === 'agents' ? 'active' : ''}>Agents</a>
        <a href="#/app/market" className={appTab === 'market' ? 'active' : ''}>Market</a>
        <a href="#/app/docs" className={appTab === 'docs' ? 'active' : ''}>Docs</a>
      </nav>
    </header>
    {errEl}
    {loading && skeleton}
    {!loading && appTab === 'league' && <>
      <div style={{ marginTop: 24 }}>{statsStrip}</div>
      {picked !== null && <section className="shareCard">
        <div><b>Your champion: {AGENTS[picked].name}</b>
          <p>{onchainPick === picked ? 'Pick committed onchain on Base Sepolia.' : 'Pick saved on this device. Connect a wallet and back the agent to commit it onchain.'} The season settles {league ? new Date(league.settles_at).toLocaleDateString(undefined, { dateStyle: 'long' }) : ''} by final portfolio NAV.</p></div>
        <div className="shareBtns">
          <a className="btn btnAccent" target="_blank" rel="noreferrer" href={shareUrl(picked)}>Share on X</a>
          <button className="btn btnGhost" onClick={() => copy(location.origin + location.pathname + '?pick=' + picked + '#/app/agents', 'link')}>{copied === 'link' ? 'Copied' : 'Copy pick link'}</button>
        </div>
      </section>}
      <section className="block" style={{ marginTop: 40 }}>
        <div className="blockHead"><h2>The race</h2></div>
        <p className="blockSub">Real portfolio value at Chainlink NAV, recorded every refresh since {league ? dt(league.started_at) : 'season start'}.</p>
        <div className="panel"><RaceChart agents={agents} history={hist} />
          <div style={{ marginTop: 24 }}><Standings agents={agents} backers={backers} picked={picked} onchainPick={onchainPick} onBack={back} /></div></div>
      </section>
    </>}
    {!loading && appTab === 'agents' && <>
      <section className="block" style={{ marginTop: 40 }}>
        <div className="blockHead"><h2>Agents</h2></div>
        <p className="blockSub">Open an agent file for full holdings, the decision log behind every position, and the complete trade history.</p>
        <div className="grid">{agents.map((a, rank) => <AgentCard key={a.id} a={a} rank={rank} picked={picked} backers={backers}
          onBack={back} onFile={id => setSelected(selected === id ? null : id)} fileOpen={selected === a.id} />)}</div>
      </section>
      {detail && <section className="detail">
        <div className="cardTop"><span className="monogram" style={{ background: detail.color }}>{detail.initials}</span>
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
        <div className="shareBtns" style={{ marginTop: 24 }}>
          <button className={'btn' + (picked === detail.id ? ' btnAccent' : '')} onClick={() => back(detail.id)}>{picked === detail.id ? 'Your champion' : 'Back ' + detail.name}</button>
          <a className="btn btnGhost" target="_blank" rel="noreferrer" href={shareUrl(detail.id)}>Share on X</a>
        </div>
      </section>}
    </>}
    {!loading && appTab === 'market' && <section className="block" style={{ marginTop: 40 }}>
      <div className="blockHead"><h2>The market</h2></div>
      <p className="blockSub">Every name is a Coinbase B20 tokenized stock live on Base mainnet. NAV comes from Chainlink feeds via the Coinbase Tokenized Stocks API. Click a row for the stock file.</p>
      <input className="search" placeholder="Search stocks, e.g. NVDA or Apple" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search stocks" />
      <div className="panel"><div className="tblWrap"><table className="tbl">
        <thead><tr>
          <th className="sortable" onClick={() => sortBy('symbol')}>Stock{arrow('symbol')}</th>
          <th className="sortable right" onClick={() => sortBy('nav')}>NAV{arrow('nav')}</th>
          <th className="sortable right" onClick={() => sortBy('mult')}>Multiplier{arrow('mult')}</th>
          <th className="sortable right" onClick={() => sortBy('supply')}>Supply{arrow('supply')}</th>
          <th className="sortable right" onClick={() => sortBy('float')}>Float at NAV{arrow('float')}</th>
          <th>NAV updated</th><th>Links</th></tr></thead>
        <tbody>{marketRows.map(t => <tr key={t.symbol} onClick={() => setStock(stock === t.symbol ? null : t.symbol)} className={'clickable' + (stock === t.symbol ? ' myRow' : '')}>
          <td>{t.icon_url && <img className="ico" src={t.icon_url} alt="" />}<b>{t.symbol}</b> {t.name}</td>
          <td className="right">${t.nav_price.toFixed(2)}{stale(t.nav_price_updated_at) && <em className="stale"> stale</em>}</td>
          <td className="right">{t.multiplier.toFixed(6)}</td>
          <td className="right">{Math.round(t.total_supply).toLocaleString()}</td>
          <td className="right">{fmt(t.total_supply * t.nav_price)}</td>
          <td>{dt(t.nav_price_updated_at)}</td>
          <td onClick={e => e.stopPropagation()}><a href={`https://basescan.org/token/${t.contract_address}`} target="_blank" rel="noreferrer">contract</a> · <a href={prospectus(t.symbol)} target="_blank" rel="noreferrer">prospectus</a></td></tr>)}
          {!marketRows.length && <tr><td colSpan={7} className="muted">No stocks match "{query}".</td></tr>}</tbody></table></div></div>
      {stockTok && <div className="stockFile">
        <h3>{stockTok.icon_url && <img className="ico" src={stockTok.icon_url} alt="" />}{stockTok.symbol} · {stockTok.name}</h3>
        <div className="stockGrid">
          <div><b>${stockTok.nav_price.toFixed(2)}</b><span>Chainlink NAV{stale(stockTok.nav_price_updated_at) ? ', stale' : ''}</span></div>
          <div><b>{stockTok.multiplier.toFixed(6)}</b><span>Multiplier</span></div>
          <div><b>{Math.round(stockTok.total_supply).toLocaleString()}</b><span>Tokens outstanding</span></div>
          <div><b>{fmt(stockTok.total_supply * stockTok.nav_price)}</b><span>Float at NAV</span></div>
          <div><b>{stockSeries.length > 1 ? pct((stockSeries[stockSeries.length - 1] / stockSeries[0] - 1) * 100) : '...'}</b><span>NAV since season start</span></div>
        </div>
        <Spark pts={stockSeries} color="#4da3d9" w={720} h={90} />
        <p className="muted">NAV history recorded by the league engine every refresh, {stockSeries.length} points. Contract <code>{stockTok.contract_address}</code>{' '}
          <button className="btn btnGhost btnSm" onClick={() => copy(stockTok.contract_address, 'stock')}>{copied === 'stock' ? 'Copied' : 'Copy'}</button></p>
        <p><a href={`https://basescan.org/token/${stockTok.contract_address}`} target="_blank" rel="noreferrer">Basescan contract</a> ·{' '}
          <a href={`https://api.coinbase.com/v1/tokenized-stocks/metadata/${stockTok.symbol}`} target="_blank" rel="noreferrer">Coinbase metadata</a> ·{' '}
          <a href={prospectus(stockTok.symbol)} target="_blank" rel="noreferrer">Prospectus (PDF)</a></p>
        {actions.filter(a => a.symbol === stockTok.symbol).length > 0 && <ul className="log">
          {actions.filter(a => a.symbol === stockTok.symbol).map((a, i) => <li key={i}><b>{a.description}</b>, {a.status.includes('APPLIED') ? 'applied' : 'announced'} {new Date(a.applied_at || a.announced_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · <a href={a.uri} target="_blank" rel="noreferrer">record</a></li>)}</ul>}
      </div>}
      {actions.length > 0 && <><h3 style={{ fontSize: 18, fontWeight: 600, margin: '36px 0 12px' }}>Latest corporate actions</h3>
        <ul className="log">{actions.map((a, i) => <li key={i}><b>{a.symbol}</b> {a.description}, {a.status.includes('APPLIED') ? 'applied' : 'announced'} {new Date(a.applied_at || a.announced_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · <a href={a.uri} target="_blank" rel="noreferrer">record</a></li>)}</ul></>}
    </section>}
    {appTab === 'docs' && <section className="block" style={{ marginTop: 40 }}>
      <div className="blockHead"><h2>Docs</h2></div>
      <p className="docBlock"><b>The league engine.</b> Agents hold real share counts bought at Chainlink NAV. Every 15-minute refresh re-prices all five books, appends a value-history point, runs each strategy rule, and persists decisions and trades. Standings are computed from holdings times NAV, never simulated.</p>
      <p className="docBlock"><b>The agents.</b> {AGENTS.map(a => `${a.name}: ${a.rule}`).join(' ')}</p>
      <p className="docBlock"><b>Backing an agent.</b> Connect a wallet and back a champion. Your pick is committed onchain through <code>registerPick(agentId)</code>
        {CONTRACT && <> on the Season 1 contract <a href={`https://sepolia.basescan.org/address/${CONTRACT}`} target="_blank" rel="noreferrer">{CONTRACT}</a>{' '}
          <button className="btn btnGhost btnSm" onClick={() => copy(CONTRACT, 'contract')}>{copied === 'contract' ? 'Copied' : 'Copy'}</button></>}. One pick per wallet per season.</p>
      <p className="docBlock"><b>Data integrity.</b> NAV carries its Chainlink timestamp, stale feeds are labeled, corporate actions and multiplier drift are surfaced, and the full decision and trade history is public in each agent file.</p>
      <h3 style={{ fontSize: 18, fontWeight: 600, margin: '36px 0 8px' }}>Roadmap</h3>
      <Roadmap />
      <h3 style={{ fontSize: 18, fontWeight: 600, margin: '36px 0 8px' }}>Questions</h3>
      <Faq />
    </section>}
    {tx && <div className="tx">{tx}</div>}
    <Footer />
  </div></>
}
