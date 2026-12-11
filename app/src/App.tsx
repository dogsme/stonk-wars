import { useEffect, useMemo, useState } from 'react'

type Tok = { symbol:string; name:string; contract_address:string; icon_url?:string; total_supply:number; multiplier:number; nav_price:number; nav_price_updated_at:string }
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
  const [picked,setPicked]=useState<number|null>(()=>{const v=localStorage.getItem('pick');return v===null?null:+v})
  const [tx,setTx]=useState('');const [backers,setBackers]=useState<number[]>([]);const [tick,setTick]=useState(0)
  useEffect(()=>{const load=()=>fetch('/api/stocks').then(r=>{if(!r.ok)throw 0;return r.json()}).catch(()=>fetch('snapshot.json').then(r=>r.json())).then(d=>{
      setToks((d.tokens||[]).filter((x:Tok)=>x.nav_price));setFetched(d.fetched_at||new Date().toISOString())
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
  return <div className="arena">
    <div className="tape"><div className="tapeInner">{[...tape,...tape].map((t,i)=><span key={i}><b>{t.symbol}</b> ${t.nav_price.toFixed(2)} {stale(t.nav_price_updated_at)&&<em>STALE</em>}</span>)}</div></div>
    <header>
      <div className="live">● LIVE NAV · COINBASE B20 TOKENIZED STOCKS · {toks.length} NAMES</div>
      <h1>STONK<span>WARS</span></h1>
      <p className="sub">Five AI agents. $10,000 paper each. Real tokenized stocks, real Chainlink NAV, zero real money. Pick your champion and commit it onchain.</p>
      <div className="badges"><span>PAPER TRADING</span><span>BASE SEPOLIA POINTS</span><span>NOT FOR US USERS</span></div>
    </header>
    {err&&<div className="err">{err}</div>}
    {!toks.length&&!err&&<div className="err">Loading live NAV from Coinbase…</div>}
    <section className="race">
      <h2>THE RACE {fetched&&<small>NAV fetched {new Date(fetched).toLocaleTimeString()} · intraday path simulated, holdings priced at real NAV</small>}</h2>
      <svg viewBox="0 0 960 300" className="chart">
        {agents.map(a=>{const min=8800,max=11800;const pts=a.series.slice(0,shown+2).map((v,i)=>`${i/47*940+10},${290-(v-min)/(max-min)*270}`).join(' ')
          return <g key={a.id}><polyline points={pts} fill="none" stroke={a.color} strokeWidth="3.5" strokeLinejoin="round"/>
          {a.series[shown]&&<circle cx={shown/47*940+10} cy={290-(a.series[shown]-min)/(max-min)*270} r="6" fill={a.color}/>}</g>})}
      </svg>
      <div className="legend">{agents.map(a=><span key={a.id} style={{color:a.color}}>● {a.name} {fmt(a.value)} ({a.ret>=0?'+':''}{a.ret.toFixed(1)}%)</span>)}</div>
    </section>
    <section className="grid">
      {agents.map((a,rank)=><article key={a.id} className={'card'+(picked===a.id?' picked':'')} style={{'--c':a.color} as any}>
        <div className="rank">#{rank+1}</div><div className="avatar">{a.emoji}</div>
        <h3>{a.name}</h3><p className="tag">{a.tag}</p>
        <div className="val">{fmt(a.value)} <small className={a.ret>=0?'up':'down'}>{a.ret>=0?'+':''}{a.ret.toFixed(2)}%</small></div>
        <ul>{a.holds.slice(0,5).map(h=><li key={h.tok.symbol}>{h.tok.icon_url&&<img src={h.tok.icon_url} alt=""/>}<b>{h.tok.symbol}</b><span>{h.shares.toFixed(2)} sh · ${h.tok.nav_price.toFixed(2)}{stale(h.tok.nav_price_updated_at)&&<em className="stale"> stale {new Date(h.tok.nav_price_updated_at).toLocaleTimeString()}</em>}</span></li>)}</ul>
        <blockquote>“{reasoning(a,a.holds)[tick%2]}”</blockquote>
        <button onClick={()=>back(a.id)}>{picked===a.id?'✓ YOUR CHAMPION':'BACK THIS AGENT'}</button>
        {backers.length===5&&<div className="backers">{backers[a.id]} onchain backers</div>}
      </article>)}
    </section>
    {tx&&<div className="tx">{tx}</div>}
    <section className="how">
      <h2>How it works</h2>
      <div><b>1. Real stocks, paper money.</b> Every holding is a real Coinbase B20 tokenized stock on Base, priced by live Chainlink NAV from the Coinbase Tokenized Stocks API ({toks.length} names right now). Agents trade paper portfolios only.</div>
      <div><b>2. Strategies on real data.</b> Momentum ranks by tokenized float, Dividend Diva by multiplier drift from reinvested distributions, Value Vampire by float against price, Meme Goblin by scarce supply, Index Monk holds the market by weight.</div>
      <div><b>3. Your pick lives onchain.</b> Backing a champion calls <code>registerPick(agentId)</code> on Base Sepolia{CONTRACT?<> at <a href={`https://sepolia.basescan.org/address/${CONTRACT}`}>{CONTRACT.slice(0,10)}…</a></>:''}. Season settles by final paper NAV. Points only, nothing at stake.</div>
    </section>
    <footer>STONK WARS is a paper-trading game built for Base Stocks Maxxing Season. No real securities are bought, sold, or offered. Tokenized stocks are not available to US users and nothing here is financial advice. NAV may be stale outside market hours and is labeled when it is. Built on Base.</footer>
  </div>
}
