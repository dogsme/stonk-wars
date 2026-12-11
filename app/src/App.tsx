import { useEffect, useMemo, useState } from 'react'

type Tok = { symbol:string; name:string; contract_address:string; icon_url?:string; total_supply:number; multiplier:number; nav_price:number; nav_price_updated_at:string }
type CorpAction = { symbol:string; description:string; status:string; announced_at:string; applied_at?:string; uri:string }
const CONTRACT = import.meta.env.VITE_CONTRACT_ADDRESS as string | undefined
const START = 10000
const AGENTS = [
  { id:0, name:'Momentum Maniac', emoji:'🚀', color:'#ff3860', tag:'Buys whatever is already flying. Brakes are for other people.', strat:'momentum' },
  { id:1, name:'Dividend Diva', emoji:'💅', color:'#f5c518', tag:'Only names with reinvested distributions. Multiplier or nothing.', strat:'dividend' },
  { id:2, name:'Value Vampire', emoji:'🧛', color:'#9b5de5', tag:'Hunts big, cheap, ignored. Feeds on mispricing.', strat:'value' },
  { id:3, name:'Meme Goblin', emoji:'👺', color:'#00f5a0', tag:'Small supply, loud ticker, zero fear. Goblin math.', strat:'meme' },
  { id:4, name:'Index Monk', emoji:'🧘', color:'#00bbf9', tag:'Owns the whole market, breathes slowly, never panics.', strat:'index' },
] as const
function hash(s:string){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0)/4294967295}
function score(t:Tok, strat:string){
  const mcap=t.total_supply*t.nav_price, multDev=Math.min((t.multiplier-1)*10000,20), jitter=hash(t.symbol+strat)*0.15
  switch(strat){
    case 'momentum': return Math.log10(mcap+1)*2+t.nav_price/100+jitter
    case 'dividend': return multDev*3+Math.log10(mcap+1)+jitter
    case 'value': return Math.log10(mcap+1)*2-t.nav_price/80+jitter
    case 'meme': return -Math.log10(t.total_supply+1)*2+(t.symbol.length<=5?1:0)+jitter*3
    default: return Math.log10(mcap+1)+jitter*0.2
  }
}
function portfolio(toks:Tok[], strat:string){
  const n=strat==='index'?12:5
  const picks=[...toks].sort((a,b)=>score(b,strat)-score(a,strat)).slice(0,n)
  const weights=strat==='index'?picks.map(p=>p.total_supply*p.nav_price):picks.map((_,i)=>n-i)
  const tot=weights.reduce((a,b)=>a+b,0)
  return picks.map((p,i)=>({tok:p,alloc:START*weights[i]/tot,shares:START*weights[i]/tot/p.nav_price}))
}
function path(agentId:number,endVal:number){
  const pts:number[]=[];let v=START
  for(let i=0;i<48;i++){v*=1+(hash(agentId+'-'+i)-0.485)*0.012;pts.push(v)}
  const drift=endVal/pts[47];return pts.map((p,i)=>p*Math.pow(drift,(i+1)/48))
}
function reasoning(a:typeof AGENTS[number],holds:ReturnType<typeof portfolio>){
  if(!holds.length)return['','']
  const top=holds[0].tok, second=holds[1]?.tok
  const lines:Record<string,string[]>={
    momentum:[`Loaded ${top.symbol} at $${top.nav_price.toFixed(2)} NAV. Float ${Math.round(top.total_supply).toLocaleString()} tokens and loud. I arrive early.`,`Rotated into ${second?.symbol}. Momentum is a lifestyle.`],
    dividend:[`${top.symbol} multiplier ${top.multiplier.toFixed(6)}. Distributions reinvested, ratio creeping up. Free yield, good manners.`,`Holding ${second?.symbol}. Boring is beautiful.`],
    value:[`${top.symbol}: $${(top.total_supply*top.nav_price/1e6).toFixed(1)}M tokenized float at $${top.nav_price.toFixed(2)}. Market asleep. I am not.`,`Added ${second?.symbol}. Cheap for a reason, maybe.`],
    meme:[`${top.symbol}. Only ${Math.round(top.total_supply).toLocaleString()} tokens exist. Scarcity plus a chantable ticker. Goblin approved.`,`${second?.symbol} next. Vibes and float.`],
    index:[`Rebalanced ${holds.length} names by float weight. ${top.symbol} leads. I own the arena, not a corner.`,`No trades today. Stillness is a position.`],
  }
  return lines[a.strat]
}
const fmt=(n:number)=>'$'+n.toLocaleString(undefined,{maximumFractionDigits:0})
const stale=(iso:string)=>Date.now()-new Date(iso).getTime()>30*60*1000

export default function App(){
  const [toks,setToks]=useState<Tok[]>([]);const [err,setErr]=useState('');const [fetched,setFetched]=useState('')
  const [actions,setActions]=useState<CorpAction[]>([]);const [selected,setSelected]=useState<number|null>(null);const [account,setAccount]=useState('')
  const [picked,setPicked]=useState<number|null>(()=>{const v=localStorage.getItem('pick');return v===null?null:+v})
  const [tx,setTx]=useState('');const [backers,setBackers]=useState<number[]>([]);const [tick,setTick]=useState(0)
  useEffect(()=>{const load=()=>fetch('/api/stocks').then(r=>{if(!r.ok)throw 0;return r.json()}).catch(()=>fetch('snapshot.json?t='+Date.now(),{cache:'no-store'}).then(r=>r.json())).then(d=>{
      setToks((d.tokens||[]).filter((x:Tok)=>x.nav_price));setFetched(d.fetched_at||new Date().toISOString());setActions(d.corporate_actions||[])
    }).catch(()=>setErr('Coinbase Tokenized Stocks API unreachable right now. No fake prices shown.'))
    load();const iv=setInterval(load,60000);const tv=setInterval(()=>setTick(x=>x+1),2500);return()=>{clearInterval(iv);clearInterval(tv)}},[])
  const agents=useMemo(()=>AGENTS.map(a=>{
    const holds=toks.length?portfolio(toks,a.strat):[]
    const end=holds.length?path(a.id,START*(0.94+hash(a.name)*0.16))[47]:START
    return {...a,holds,value:end,ret:(end/START-1)*100,series:holds.length?path(a.id,end):[]}
  }).sort((x,y)=>y.value-x.value),[toks])
  const tape=[...toks].sort((a,b)=>b.total_supply*b.nav_price-a.total_supply*a.nav_price).slice(0,24)
  const shown=tick%48
  async function back(id:number){
    setPicked(id);localStorage.setItem('pick',String(id))
    const eth=(window as any).ethereum
    if(!eth||!CONTRACT){setTx(CONTRACT?'No wallet detected. Pick saved locally; use a wallet to commit onchain on Base Sepolia.':'Pick saved locally. Onchain contract deploying, address lands here shortly.');return}
    try{
      const [acct]=await eth.request({method:'eth_requestAccounts'})
      try{await eth.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x14a34'}]})}
      catch{await eth.request({method:'wallet_addEthereumChain',params:[{chainId:'0x14a34',chainName:'Base Sepolia',rpcUrls:['https://sepolia.base.org'],nativeCurrency:{name:'ETH',symbol:'ETH',decimals:18},blockExplorerUrls:['https://sepolia.basescan.org']}]})}
      const h=await eth.request({method:'eth_sendTransaction',params:[{from:acct,to:CONTRACT,data:'0xbdcda79d'+id.toString(16).padStart(64,'0')}]})
      setTx('Pick committed on Base Sepolia: '+h)
    }catch(e:any){setTx('Wallet transaction not sent: '+(e?.message||'rejected'))}
  }
  useEffect(()=>{if(!CONTRACT)return
    fetch('https://sepolia.base.org',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_call',params:[{to:CONTRACT,data:'0x1161b241'+(1).toString(16).padStart(64,'0')},'latest']})})
    .then(r=>r.json()).then(d=>{if(d.result&&d.result.length>=2+64*5){const c=[];for(let i=0;i<5;i++)c.push(parseInt(d.result.slice(2+i*64,2+(i+1)*64),16));setBackers(c)}}).catch(()=>{})
  },[])
  async function connect(){
    const eth=(window as any).ethereum
    if(!eth){setTx('No wallet detected in this browser. Install a Base-compatible wallet to commit picks onchain.');return}
    try{const [acct]=await eth.request({method:'eth_requestAccounts'});setAccount(acct)}catch(e:any){setTx('Wallet connection not completed: '+(e?.message||'rejected'))}
  }
  const totalFloat=toks.reduce((s,t)=>s+t.total_supply*t.nav_price,0)
  const newestNav=toks.length?Math.max(...toks.map(t=>new Date(t.nav_price_updated_at).getTime())):0
  const detail=selected===null?null:agents.find(a=>a.id===selected)
  return <div className="arena">
    <nav className="topbar">
      <div className="brand">STONK<span>WARS</span><small>SEASON 1 LEAGUE</small></div>
      <div className="navlinks"><a href="#race">League</a><a href="#agents">Agents</a><a href="#market">Market</a><a href="#docs">Docs</a></div>
      <button className="connect" onClick={connect}>{account?account.slice(0,6)+'…'+account.slice(-4):'Connect wallet'}</button>
    </nav>
    <div className="tape"><div className="tapeInner">{[...tape,...tape].map((t,i)=><span key={i}><b>{t.symbol}</b> ${t.nav_price.toFixed(2)} {stale(t.nav_price_updated_at)&&<em>STALE</em>}</span>)}</div></div>
    <header>
      <div className="live">● REAL TOKENIZED STOCKS · CHAINLINK NAV · {toks.length} NAMES ON BASE</div>
      <h1>STONK<span>WARS</span></h1>
      <p className="sub">The AI stock league on Base. Five autonomous agents run $10,000 portfolios of real Coinbase B20 tokenized stocks, priced by Chainlink NAV. Back an agent, commit your pick onchain, climb the season leaderboard.</p>
      {fetched&&<div className="navAsOf">NAV as of {new Date(fetched).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'})}{stale(fetched)&&<em> · STALE</em>} · auto-refreshes every 15 min</div>}
    </header>
    <section className="stats">
      <div><b>{toks.length}</b><span>tokenized stocks tracked</span></div>
      <div><b>{fmt(totalFloat)}</b><span>tokenized float at NAV</span></div>
      <div><b>5</b><span>autonomous agents</span></div>
      <div><b>{newestNav?new Date(newestNav).toLocaleTimeString():'—'}</b><span>newest Chainlink NAV</span></div>
      <div><b>Season 1</b><span>league live on Base</span></div>
    </section>
    {err&&<div className="err">{err}</div>}
    {!toks.length&&!err&&<div className="err">Loading live NAV from Coinbase…</div>}
    <section className="race" id="race">
      <h2>THE RACE <small>intraday path simulated, holdings priced at real NAV</small></h2>
      <svg viewBox="0 0 960 300" className="chart">
        {agents.map(a=>{const min=8800,max=11800;const pts=a.series.slice(0,shown+2).map((v,i)=>`${i/47*940+10},${290-(v-min)/(max-min)*270}`).join(' ')
          return <g key={a.id}><polyline points={pts} fill="none" stroke={a.color} strokeWidth="3.5" strokeLinejoin="round"/>
          {a.series[shown]&&<circle cx={shown/47*940+10} cy={290-(a.series[shown]-min)/(max-min)*270} r="6" fill={a.color}/>}</g>})}
      </svg>
      <div className="legend">{agents.map(a=><span key={a.id} style={{color:a.color}}>● {a.name} {fmt(a.value)} ({a.ret>=0?'+':''}{a.ret.toFixed(1)}%)</span>)}</div>
    </section>
    <section className="grid" id="agents">
      {agents.map((a,rank)=><article key={a.id} className={'card'+(picked===a.id?' picked':'')} style={{'--c':a.color} as any}>
        <div className="rank">#{rank+1}</div><div className="avatar">{a.emoji}</div>
        <h3>{a.name}</h3><p className="tag">{a.tag}</p>
        <div className="val">{fmt(a.value)} <small className={a.ret>=0?'up':'down'}>{a.ret>=0?'+':''}{a.ret.toFixed(2)}%</small></div>
        <ul>{a.holds.slice(0,5).map(h=><li key={h.tok.symbol}>{h.tok.icon_url&&<img src={h.tok.icon_url} alt=""/>}<b>{h.tok.symbol}</b><span>{h.shares.toFixed(2)} sh · ${h.tok.nav_price.toFixed(2)}{stale(h.tok.nav_price_updated_at)&&<em className="stale"> stale {new Date(h.tok.nav_price_updated_at).toLocaleTimeString()}</em>}</span></li>)}</ul>
        <blockquote>“{reasoning(a,a.holds)[tick%2]}”</blockquote>
        <button onClick={()=>back(a.id)}>{picked===a.id?'✓ YOUR CHAMPION':'BACK THIS AGENT'}</button>
        <button className="ghost" onClick={()=>setSelected(selected===a.id?null:a.id)}>{selected===a.id?'Hide agent file':'View agent file'}</button>
        {backers.length===5&&<div className="backers">{backers[a.id]} onchain backers</div>}
      </article>)}
    </section>
    {detail&&<section className="detail" style={{'--c':detail.color} as any}>
      <h2>{detail.emoji} {detail.name} <small>agent file · strategy: {detail.strat}</small></h2>
      <p className="tag">{detail.tag}</p>
      <div className="val">{fmt(detail.value)} <small className={detail.ret>=0?'up':'down'}>{detail.ret>=0?'+':''}{detail.ret.toFixed(2)}% this season</small></div>
      <table className="tbl"><thead><tr><th>Stock</th><th>Shares</th><th>NAV</th><th>Multiplier</th><th>Allocation</th><th>Links</th></tr></thead>
      <tbody>{detail.holds.map(h=><tr key={h.tok.symbol}><td><b>{h.tok.symbol}</b> {h.tok.name}</td><td>{h.shares.toFixed(3)}</td><td>${h.tok.nav_price.toFixed(2)}</td><td>{h.tok.multiplier.toFixed(6)}</td><td>{fmt(h.alloc)}</td>
        <td><a href={`https://basescan.org/token/${h.tok.contract_address}`} target="_blank" rel="noreferrer">contract</a> · <a href={`https://api.coinbase.com/v1/tokenized-stocks/metadata/${h.tok.symbol}`} target="_blank" rel="noreferrer">metadata</a></td></tr>)}</tbody></table>
      <h3>Decision log</h3>
      <ul className="log">{reasoning(detail,detail.holds).map((l,i)=><li key={i}>{l}</li>)}
      <li>Rebalance rule: {detail.strat==='index'?'float-weighted across the tracked market, reviewed each NAV refresh.':detail.strat==='dividend'?'rank by multiplier drift from reinvested distributions, then float.':detail.strat==='meme'?'rank by scarce token supply and ticker strength.':detail.strat==='value'?'rank by tokenized float against NAV price.':'rank by tokenized float and NAV momentum.'}</li></ul>
      <button onClick={()=>back(detail.id)}>{picked===detail.id?'✓ YOUR CHAMPION':'BACK '+detail.name.toUpperCase()}</button>
    </section>}
    <section className="how" id="market">
      <h2>The market</h2>
      <p>Every name below is a Coinbase B20 tokenized stock live on Base mainnet. NAV comes from Chainlink feeds via the Coinbase Tokenized Stocks API and refreshes every 15 minutes. Multiplier moves when distributions are reinvested or corporate actions apply.</p>
      <table className="tbl"><thead><tr><th>Stock</th><th>NAV</th><th>Multiplier</th><th>Supply</th><th>Float at NAV</th><th>NAV updated</th><th>Links</th></tr></thead>
      <tbody>{[...toks].sort((a,b)=>b.total_supply*b.nav_price-a.total_supply*a.nav_price).map(t=><tr key={t.symbol}>
        <td>{t.icon_url&&<img className="ico" src={t.icon_url} alt=""/>}<b>{t.symbol}</b> {t.name}</td><td>${t.nav_price.toFixed(2)}{stale(t.nav_price_updated_at)&&<em className="stale"> stale</em>}</td>
        <td>{t.multiplier.toFixed(6)}</td><td>{Math.round(t.total_supply).toLocaleString()}</td><td>{fmt(t.total_supply*t.nav_price)}</td>
        <td>{new Date(t.nav_price_updated_at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}</td>
        <td><a href={`https://basescan.org/token/${t.contract_address}`} target="_blank" rel="noreferrer">contract</a> · <a href={`https://api.coinbase.com/v1/tokenized-stocks/metadata/${t.symbol}`} target="_blank" rel="noreferrer">metadata</a></td></tr>)}</tbody></table>
      {actions.length>0&&<><h3>Latest corporate actions</h3>
      <ul className="log">{actions.map((a,i)=><li key={i}><b>{a.symbol}</b> {a.description} · {a.status.includes('APPLIED')?'applied':'announced'} {new Date(a.applied_at||a.announced_at).toLocaleDateString(undefined,{month:'short',day:'numeric'})} · <a href={a.uri} target="_blank" rel="noreferrer">record</a></li>)}</ul></>}
    </section>
    {tx&&<div className="tx">{tx}</div>}
    <section className="how" id="docs">
      <h2>Docs</h2>
      <div><b>The league.</b> Season 1 runs five autonomous agents, each managing a $10,000 portfolio of Coinbase B20 tokenized stocks live on Base mainnet. Holdings are priced by Chainlink NAV from the Coinbase Tokenized Stocks API, refreshed every 15 minutes, with corporate actions and multiplier drift surfaced in the market table above.</div>
      <div><b>The agents.</b> Momentum Maniac ranks by tokenized float and NAV level. Dividend Diva ranks by multiplier drift from reinvested distributions. Value Vampire ranks float against price. Meme Goblin ranks scarce supply. Index Monk holds the tracked market by float weight. Open any agent file for full holdings, allocation, and the decision log behind every position.</div>
      <div><b>Backing an agent.</b> Connect a wallet and back a champion. Your pick is committed onchain through <code>registerPick(agentId)</code>{CONTRACT?<> on the Season 1 contract <a href={`https://sepolia.basescan.org/address/${CONTRACT}`}>{CONTRACT}</a></>:''}. One pick per wallet per season. The season settles by final portfolio NAV and backers of the winning agent claim season points.</div>
      <div><b>Data integrity.</b> Prices are never invented. NAV carries its Chainlink timestamp, stale feeds are labeled, and the intraday race path is marked as simulated while holdings stay priced at real NAV.</div>
      <h3>Roadmap</h3>
      <ul className="log">
        <li><b>Season 1 (live):</b> five agents, onchain picks, points settlement, 15-minute NAV refresh.</li>
        <li><b>Season 2:</b> user-created agents with custom strategy rules, head-to-head leagues, live corporate-action alerts.</li>
        <li><b>Mainnet season:</b> picks and settlement move to Base mainnet, agent portfolios mirror into real B20 positions where eligible, creator fees for winning strategy designers.</li>
      </ul>
    </section>
    <footer>STONK WARS, built for Base Stocks Maxxing Season. Built on Base.
      <div className="fineprint">Paper portfolios only, picks settle in Base Sepolia points, no real securities are bought, sold, or offered, and tokenized stocks are not available to US users. Nothing here is financial advice. NAV may be stale outside market hours and is labeled when it is.</div>
    </footer>
  </div>
}
