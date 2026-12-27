import { useCallback, useEffect, useMemo, useState } from 'react'

export type DeFiTok = { symbol: string; name: string; nav_price: number; icon_url?: string }

const DEPLOYED = '0x5802aaf4f52bb31da60d3d5d512726dd8bab53bd'
export const DEFI_ADDRESS = (import.meta.env.VITE_DEFI_ADDRESS as string | undefined) || DEPLOYED
const RPC = 'https://sepolia.base.org'
const SEL = {
  claimFaucet: '0x4fe15335', checkIn: '0x183ff085', swapBuy: '0xc3c1cfc6', swapSell: '0x825db4c5',
  addLiquidity: '0x8cd81c00', removeLiquidity: '0x3950a311', stakeStock: '0x95126da1',
  unstakeStock: '0xc84d3988', vaultDeposit: '0x5729b394', vaultWithdraw: '0xfb839dda',
  claimPoints: '0x04d092c7', userInfo: '0x1959a002', userStocks: '0x54fde635',
  allPools: '0xc5c63e65', leaderboard: '0xeb56b740',
}
const ORDER = ['AAPLc', 'AMZNc', 'ANTc', 'CRCLc', 'GOOGLc', 'INTCc', 'METAc', 'MSFTc', 'MSTRc', 'NVDAc', 'SNDKc', 'SPCXc', 'TSLAc']

const word = (n: bigint | number) => BigInt(n).toString(16).padStart(64, '0')
const addrWord = (a: string) => a.slice(2).toLowerCase().padStart(64, '0')
const toWei = (s: string) => {
  const [i, f = ''] = s.trim().split('.')
  return BigInt(i || '0') * 10n ** 18n + BigInt((f + '0'.repeat(18)).slice(0, 18) || '0')
}
const fromWei = (w: bigint) => Number(w) / 1e18
const fmtUsd = (n: number) => '$' + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtNum = (n: number, d = 4) => n.toLocaleString(undefined, { maximumFractionDigits: d })

async function ethCall(data: string): Promise<string> {
  const r = await fetch(RPC, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: DEFI_ADDRESS, data }, 'latest'] }),
  })
  const j = await r.json()
  if (!j.result) throw new Error(j.error?.message || 'RPC read failed')
  return j.result as string
}
const words = (hex: string) => {
  const out: bigint[] = []
  for (let i = 2; i + 64 <= hex.length; i += 64) out.push(BigInt('0x' + hex.slice(i, i + 64)))
  return out
}

type Sim = {
  usd: number; points: number; vault: number; lastFaucet: number; lastCheckIn: number
  held: Record<string, number>; staked: Record<string, number>; lp: Record<string, number>
  pools: Record<string, { usd: number; stock: number; shares: number }>
}
const emptySim = (): Sim => ({ usd: 0, points: 0, vault: 0, lastFaucet: 0, lastCheckIn: 0, held: {}, staked: {}, lp: {}, pools: {} })

export default function DeFi({ toks, account, onConnect }: { toks: DeFiTok[]; account: string; onConnect: () => void }) {
  const stocks = useMemo(() => ORDER.map(sym => toks.find(t => t.symbol === sym)).filter(Boolean) as DeFiTok[], [toks])
  const [tab, setTab] = useState<'swap' | 'pools' | 'stake' | 'vault' | 'points'>('swap')
  const [mode, setMode] = useState<'onchain' | 'sim'>('onchain')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [sel, setSel] = useState(9) // NVDAc
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [amount, setAmount] = useState('1000')
  const [lpAmount, setLpAmount] = useState('1000')
  const [vaultAmount, setVaultAmount] = useState('1000')
  const [stakeAmounts, setStakeAmounts] = useState<Record<number, string>>({})
  // onchain state
  const [usd, setUsd] = useState(0); const [points, setPoints] = useState(0)
  const [pending, setPending] = useState(0); const [vault, setVault] = useState(0)
  const [held, setHeld] = useState<number[]>([]); const [staked, setStaked] = useState<number[]>([])
  const [lp, setLp] = useState<number[]>([])
  const [poolUsd, setPoolUsd] = useState<number[]>([]); const [poolStock, setPoolStock] = useState<number[]>([])
  const [poolShares, setPoolShares] = useState<number[]>([])
  const [board, setBoard] = useState<{ addr: string; pts: number }[]>([])
  const [sim, setSim] = useState<Sim>(() => {
    try { return { ...emptySim(), ...JSON.parse(localStorage.getItem('stonk-defi-sim') || '{}') } } catch { return emptySim() }
  })
  const saveSim = (s: Sim) => { setSim(s); localStorage.setItem('stonk-defi-sim', JSON.stringify(s)) }

  const refresh = useCallback(async () => {
    try {
      const pools = words(await ethCall(SEL.allPools))
      setPoolUsd(pools.slice(0, 13).map(fromWei)); setPoolStock(pools.slice(13, 26).map(fromWei))
      setPoolShares(pools.slice(26, 39).map(fromWei))
      const lb = await ethCall(SEL.leaderboard)
      const w = words(lb)
      if (w.length >= 2) {
        const aOff = Number(w[0]) / 32, pOff = Number(w[1]) / 32
        const n = Number(w[aOff]); const rows: { addr: string; pts: number }[] = []
        for (let i = 0; i < n; i++) {
          const raw = lb.slice(2 + (aOff + 1 + i) * 64, 2 + (aOff + 2 + i) * 64)
          rows.push({ addr: '0x' + raw.slice(24), pts: Number(w[pOff + 1 + i]) })
        }
        setBoard(rows.sort((a, b) => b.pts - a.pts))
      }
      if (account) {
        const ui = words(await ethCall(SEL.userInfo + addrWord(account)))
        setUsd(fromWei(ui[0])); setPoints(Number(ui[1])); setPending(Number(ui[2])); setVault(fromWei(ui[3]))
        const us = words(await ethCall(SEL.userStocks + addrWord(account)))
        setHeld(us.slice(0, 13).map(fromWei)); setStaked(us.slice(13, 26).map(fromWei)); setLp(us.slice(26, 39).map(fromWei))
      }
    } catch (e) { setMsg('Onchain read failed: ' + ((e as Error)?.message || 'RPC error') + '. Simulation mode still works.') }
  }, [account])
  useEffect(() => { refresh(); const iv = setInterval(refresh, 30000); return () => clearInterval(iv) }, [refresh])

  async function send(data: string, label: string) {
    const eth = (window as unknown as { ethereum?: { request: (a: unknown) => Promise<unknown> } }).ethereum
    if (!eth) { setMsg('No wallet detected. Install Coinbase Wallet, MetaMask or Rabby, or use Simulation mode.'); return }
    setBusy(true); setMsg(label + ': waiting for wallet…')
    try {
      const acct = ((await eth.request({ method: 'eth_requestAccounts' })) as string[])[0]
      try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x14a34' }] }) }
      catch {
        await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: '0x14a34', chainName: 'Base Sepolia', rpcUrls: [RPC], nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 }, blockExplorerUrls: ['https://sepolia.basescan.org'] }] })
      }
      const h = await eth.request({ method: 'eth_sendTransaction', params: [{ from: acct, to: DEFI_ADDRESS, data }] }) as string
      setMsg(label + ' sent on Base Sepolia: ' + h + ' (refreshing balances)')
      setTimeout(refresh, 4000); setTimeout(refresh, 10000)
    } catch (e) { setMsg(label + ' not sent: ' + ((e as Error)?.message || 'rejected')) }
    setBusy(false)
  }

  // ---- simulation engine, mirrors contract rules, clearly labelled ----
  function simAct(fn: (s: Sim) => string) {
    const s: Sim = JSON.parse(JSON.stringify(sim))
    try { const m = fn(s); saveSim(s); setMsg('Simulation: ' + m) }
    catch (e) { setMsg('Simulation: ' + ((e as Error)?.message || 'failed')) }
  }
  const sym = ORDER[sel]; const price = stocks[sel]?.nav_price || 0
  const simPool = sim.pools[sym] || { usd: 0, stock: 0, shares: 0 }

  const act = {
    faucet() {
      if (mode === 'onchain') return send(SEL.claimFaucet, 'Claim 10,000 paper USD')
      simAct(s => {
        if (Date.now() - s.lastFaucet < 86400000 && s.lastFaucet) throw new Error('faucet cooldown, try tomorrow')
        s.lastFaucet = Date.now(); s.usd += 10000; s.points += 10; return 'claimed 10,000 paper USD, +10 points'
      })
    },
    checkIn() {
      if (mode === 'onchain') return send(SEL.checkIn, 'Daily check-in')
      simAct(s => {
        if (Date.now() - s.lastCheckIn < 86400000 && s.lastCheckIn) throw new Error('already checked in today')
        s.lastCheckIn = Date.now(); s.points += 100; return 'checked in, +100 points'
      })
    },
    swap() {
      const amt = parseFloat(amount) || 0
      if (amt <= 0) { setMsg('Enter an amount above zero.'); return }
      if (mode === 'onchain') {
        return side === 'buy'
          ? send(SEL.swapBuy + word(sel) + word(toWei(amount)), `Buy ${sym}`)
          : send(SEL.swapSell + word(sel) + word(toWei(amount)), `Sell ${sym}`)
      }
      simAct(s => {
        const pool = s.pools[sym] || (s.pools[sym] = { usd: 0, stock: 0, shares: 0 })
        if (side === 'buy') {
          if (s.usd < amt) throw new Error('insufficient paper USD, claim the faucet')
          const fee = amt * 0.003, shares = (amt - fee) / price
          s.usd -= amt; s.held[sym] = (s.held[sym] || 0) + shares; pool.usd += fee
          s.points += Math.floor(amt / 100)
          return `bought ${fmtNum(shares)} ${sym} for ${fmtUsd(amt)}`
        }
        if ((s.held[sym] || 0) < amt) throw new Error('insufficient ' + sym + ' shares')
        const gross = amt * price, fee = gross * 0.003
        s.held[sym] -= amt; s.usd += gross - fee; pool.usd += fee
        s.points += Math.floor(gross / 100)
        return `sold ${fmtNum(amt)} ${sym} for ${fmtUsd(gross - fee)}`
      })
    },
    addLp() {
      const amt = parseFloat(lpAmount) || 0
      if (amt <= 0) { setMsg('Enter an amount above zero.'); return }
      if (mode === 'onchain') return send(SEL.addLiquidity + word(sel) + word(toWei(lpAmount)), `Add LP ${sym}`)
      simAct(s => {
        if (s.usd < amt) throw new Error('insufficient paper USD')
        const pool = s.pools[sym] || (s.pools[sym] = { usd: 0, stock: 0, shares: 0 })
        const poolValue = pool.usd + pool.stock * price
        const shares = pool.shares === 0 || poolValue === 0 ? amt : amt * pool.shares / poolValue
        s.usd -= amt; pool.usd += amt / 2; pool.stock += (amt / 2) / price; pool.shares += shares
        s.lp[sym] = (s.lp[sym] || 0) + shares; s.points += Math.floor(amt / 50)
        return `added ${fmtUsd(amt)} LP to ${sym} pool`
      })
    },
    removeLp() {
      const mine = mode === 'onchain' ? (lp[sel] || 0) : (sim.lp[sym] || 0)
      if (mine <= 0) { setMsg('No LP shares in the ' + sym + ' pool yet.'); return }
      if (mode === 'onchain') return send(SEL.removeLiquidity + word(sel) + word(toWei(String(mine))), `Remove LP ${sym}`)
      simAct(s => {
        const pool = s.pools[sym]; const sh = s.lp[sym] || 0
        const usdOut = pool.usd * sh / pool.shares, stockOut = pool.stock * sh / pool.shares
        pool.usd -= usdOut; pool.stock -= stockOut; pool.shares -= sh; s.lp[sym] = 0
        s.usd += usdOut; s.held[sym] = (s.held[sym] || 0) + stockOut
        return `removed LP: ${fmtUsd(usdOut)} + ${fmtNum(stockOut)} ${sym}`
      })
    },
    stake(i: number, unstake = false) {
      const s2 = ORDER[i]; const amtStr = stakeAmounts[i] || ''
      const amt = parseFloat(amtStr) || 0
      if (amt <= 0) { setMsg('Enter a share amount for ' + s2 + '.'); return }
      if (mode === 'onchain') {
        return send((unstake ? SEL.unstakeStock : SEL.stakeStock) + word(i) + word(toWei(amtStr)),
          (unstake ? 'Unstake ' : 'Stake ') + s2)
      }
      simAct(s => {
        if (unstake) {
          if ((s.staked[s2] || 0) < amt) throw new Error('insufficient staked ' + s2)
          s.staked[s2] -= amt; s.held[s2] = (s.held[s2] || 0) + amt; return `unstaked ${fmtNum(amt)} ${s2}`
        }
        if ((s.held[s2] || 0) < amt) throw new Error('insufficient ' + s2 + ', swap first')
        s.held[s2] -= amt; s.staked[s2] = (s.staked[s2] || 0) + amt; return `staked ${fmtNum(amt)} ${s2}`
      })
    },
    vaultMove(deposit: boolean) {
      const amt = parseFloat(vaultAmount) || 0
      if (amt <= 0) { setMsg('Enter an amount above zero.'); return }
      if (mode === 'onchain') {
        return send((deposit ? SEL.vaultDeposit : SEL.vaultWithdraw) + word(toWei(vaultAmount)),
          deposit ? 'Vault deposit' : 'Vault withdraw')
      }
      simAct(s => {
        if (deposit) {
          if (s.usd < amt) throw new Error('insufficient paper USD')
          s.usd -= amt; s.vault += amt; return `deposited ${fmtUsd(amt)} to vault`
        }
        if (s.vault < amt) throw new Error('insufficient vault balance')
        s.vault -= amt; s.usd += amt; return `withdrew ${fmtUsd(amt)} from vault`
      })
    },
    claimPoints() {
      if (mode === 'onchain') return send(SEL.claimPoints, 'Claim accrued points')
      setMsg('Simulation: points accrue onchain over time; simulation awards points instantly per action.')
    },
  }

  const myUsd = mode === 'onchain' ? usd : sim.usd
  const myPoints = mode === 'onchain' ? points : sim.points
  const myVault = mode === 'onchain' ? vault : sim.vault
  const myHeld = (i: number) => mode === 'onchain' ? (held[i] || 0) : (sim.held[ORDER[i]] || 0)
  const myStaked = (i: number) => mode === 'onchain' ? (staked[i] || 0) : (sim.staked[ORDER[i]] || 0)
  const myLp = (i: number) => mode === 'onchain' ? (lp[i] || 0) : (sim.lp[ORDER[i]] || 0)
  const poolVal = (i: number) => mode === 'onchain'
    ? (poolUsd[i] || 0) + (poolStock[i] || 0) * (stocks[i]?.nav_price || 0)
    : ((sim.pools[ORDER[i]]?.usd || 0) + (sim.pools[ORDER[i]]?.stock || 0) * (stocks[i]?.nav_price || 0))
  const amtNum = parseFloat(amount) || 0
  const quote = side === 'buy'
    ? `${fmtNum(price ? amtNum * 0.997 / price : 0)} ${sym} (0.30% fee to pool)`
    : `${fmtUsd(amtNum * price * 0.997)} (0.30% fee to pool)`

  const stockSelect = <select className="defiSelect" value={sel} onChange={e => setSel(+e.target.value)} aria-label="Select stock">
    {stocks.map((t, i) => <option key={t.symbol} value={i}>{t.symbol} · ${t.nav_price.toFixed(2)}</option>)}
  </select>

  return <section className="block blockApp" id="defi">
    <div className="blockHead"><h2><span className="kicker">Paper DeFi arena</span>Swap · LP · Stake · Vault · Points</h2>
      <a href={`https://sepolia.basescan.org/address/${DEFI_ADDRESS}`} target="_blank" rel="noreferrer">DeFi contract ↗</a></div>
    <p className="blockSub">Trade paper USD against the same B20 stocks at Chainlink NAV, provide liquidity, stake shares, park paper USD in the vault, and stack points. Everything runs on Base Sepolia testnet. Paper only: no real money, no securities, no presale, and points rank activity without promising a token or money.</p>

    <div className="defiBar">
      <div className="defiMode" role="tablist" aria-label="Mode">
        <button className={mode === 'onchain' ? 'active' : ''} onClick={() => setMode('onchain')}>Onchain · Base Sepolia</button>
        <button className={mode === 'sim' ? 'active' : ''} onClick={() => setMode('sim')}>Simulation · this device</button>
      </div>
      {mode === 'onchain' && !account && <button className="btn btnAccent btnSm" onClick={onConnect}>Connect wallet</button>}
      <button className="btn btnGhost btnSm" onClick={refresh}>Refresh balances</button>
    </div>
    {mode === 'sim' && <p className="defiNote">Simulation mode: balances live only in this browser, same rules and NAV prices, no wallet or gas needed. Switch to Onchain to record activity on Base Sepolia.</p>}
    {mode === 'onchain' && !account && <p className="defiNote">Pool and leaderboard data below is live from Base Sepolia. Connect a wallet to see your balances and transact; you need a little Base Sepolia ETH for gas.</p>}

    <div className="stats defiStats">
      <div><b>{fmtUsd(myUsd)}</b><span>paper USD balance</span></div>
      <div><b>{myPoints.toLocaleString()}{mode === 'onchain' && pending > 0 ? ` +${pending}` : ''}</b><span>points{mode === 'onchain' && pending > 0 ? ' (+pending)' : ''}</span></div>
      <div><b>{fmtUsd(myVault)}</b><span>in vault</span></div>
      <div><b>{fmtUsd(stocks.reduce((s, t, i) => s + (myHeld(i) + myStaked(i)) * t.nav_price, 0))}</b><span>stock value held + staked</span></div>
      <div><b>{board.length}</b><span>wallets on leaderboard</span></div>
    </div>

    <div className="defiActions">
      <button className="btn btnAccent" disabled={busy} onClick={act.faucet}>Claim 10,000 paper USD</button>
      <button className="btn" disabled={busy} onClick={act.checkIn}>Daily check-in · +100 pts</button>
      <button className="btn btnGhost" disabled={busy} onClick={act.claimPoints}>Claim accrued points</button>
    </div>
    {msg && <p className="tx defiMsg" role="status">{msg}</p>}

    <nav className="tabs defiTabs">
      {(['swap', 'pools', 'stake', 'vault', 'points'] as const).map(t =>
        <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
          {t === 'pools' ? 'Pools / LP' : t[0].toUpperCase() + t.slice(1)}</button>)}
    </nav>

    {tab === 'swap' && <div className="panel defiPanel">
      <h3>Swap at NAV</h3>
      <p className="muted">Buy or sell paper shares at the latest Chainlink NAV. The 0.30% fee goes to that stock pool, so LPs earn from trading. 1 point per $100 swapped.</p>
      <div className="defiForm">
        {stockSelect}
        <div className="defiMode">
          <button className={side === 'buy' ? 'active' : ''} onClick={() => setSide('buy')}>Buy with paper USD</button>
          <button className={side === 'sell' ? 'active' : ''} onClick={() => setSide('sell')}>Sell shares</button>
        </div>
        <label>{side === 'buy' ? 'Paper USD amount' : sym + ' shares'}
          <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <div className="defiQuote">You receive about <b>{quote}</b>
          <small>NAV ${price.toFixed(2)} · you hold {fmtNum(myHeld(sel))} {sym} · {fmtUsd(myUsd)} paper USD</small></div>
        <button className="btn btnAccent btnBlock" disabled={busy} onClick={act.swap}>
          {side === 'buy' ? `Buy ${sym}` : `Sell ${sym}`}{mode === 'sim' ? ' (simulation)' : ''}</button>
      </div>
    </div>}

    {tab === 'pools' && <div className="panel defiPanel">
      <h3>Liquidity pools</h3>
      <p className="muted">Add paper USD to a stock pool; half stays as USD reserve, half converts to stock reserve at NAV. Swap fees land in the pool. LP points: 1 per $50 added, plus 1 per $50 per day while pooled.</p>
      <div className="defiForm">
        {stockSelect}
        <label>Paper USD to add<input inputMode="decimal" value={lpAmount} onChange={e => setLpAmount(e.target.value)} /></label>
        <div className="defiQuote">{sym} pool value <b>{fmtUsd(poolVal(sel))}</b>
          <small>your LP shares {fmtNum(myLp(sel), 2)} · pool USD {fmtUsd(mode === 'onchain' ? (poolUsd[sel] || 0) : simPool.usd)} · pool stock {fmtNum(mode === 'onchain' ? (poolStock[sel] || 0) : simPool.stock)} {sym} · total LP shares {fmtNum(mode === 'onchain' ? (poolShares[sel] || 0) : simPool.shares, 2)}</small></div>
        <div className="defiRow">
          <button className="btn btnAccent" disabled={busy} onClick={act.addLp}>Add liquidity</button>
          <button className="btn btnGhost" disabled={busy} onClick={act.removeLp}>Remove all my LP</button>
        </div>
      </div>
      <div className="tblWrap"><table className="tbl">
        <thead><tr><th>Pool</th><th className="right">NAV</th><th className="right">Pool value</th><th className="right">My LP shares</th></tr></thead>
        <tbody>{stocks.map((t, i) => <tr key={t.symbol} className={'clickable' + (sel === i ? ' myRow' : '')} onClick={() => setSel(i)}>
          <td><b>{t.symbol}</b> {t.name}</td><td className="right">${t.nav_price.toFixed(2)}</td>
          <td className="right">{fmtUsd(poolVal(i))}</td><td className="right">{fmtNum(myLp(i), 2)}</td></tr>)}</tbody>
      </table></div>
    </div>}

    {tab === 'stake' && <div className="panel defiPanel">
      <h3>Stake shares</h3>
      <p className="muted">Stake paper shares you bought. Points accrue at 1 per $100 staked per day, claimable any time. Unstake returns shares instantly, no lockup.</p>
      <div className="tblWrap"><table className="tbl">
        <thead><tr><th>Stock</th><th className="right">Held</th><th className="right">Staked</th><th>Shares</th><th></th></tr></thead>
        <tbody>{stocks.map((t, i) => <tr key={t.symbol}>
          <td><b>{t.symbol}</b><small className="defiSub">${t.nav_price.toFixed(2)}</small></td>
          <td className="right">{fmtNum(myHeld(i))}</td><td className="right">{fmtNum(myStaked(i))}</td>
          <td><input className="defiMini" inputMode="decimal" placeholder="0.0" aria-label={'Shares of ' + t.symbol}
            value={stakeAmounts[i] || ''} onChange={e => setStakeAmounts({ ...stakeAmounts, [i]: e.target.value })} /></td>
          <td className="right"><span className="defiRow">
            <button className="btn btnSm" disabled={busy} onClick={() => act.stake(i)}>Stake</button>
            <button className="btn btnGhost btnSm" disabled={busy} onClick={() => act.stake(i, true)}>Unstake</button>
          </span></td></tr>)}</tbody>
      </table></div>
    </div>}

    {tab === 'vault' && <div className="panel defiPanel">
      <h3>Paper USD vault</h3>
      <p className="muted">Park paper USD and earn points at 1 per $200 per day. Withdraw any time, full balance, no lockup and no yield in money, points only.</p>
      <div className="defiForm">
        <label>Paper USD amount<input inputMode="decimal" value={vaultAmount} onChange={e => setVaultAmount(e.target.value)} /></label>
        <div className="defiQuote">In vault <b>{fmtUsd(myVault)}</b>
          <small>wallet paper USD {fmtUsd(myUsd)} · rate 1 pt / $200 / day</small></div>
        <div className="defiRow">
          <button className="btn btnAccent" disabled={busy} onClick={() => act.vaultMove(true)}>Deposit to vault</button>
          <button className="btn btnGhost" disabled={busy} onClick={() => act.vaultMove(false)}>Withdraw</button>
        </div>
      </div>
    </div>}

    {tab === 'points' && <div className="panel defiPanel">
      <h3>Points leaderboard</h3>
      <p className="muted">Live from the Base Sepolia contract, sorted by points including pending accrual. Points rank activity in the arena. They do not promise a token, an airdrop, or money.</p>
      <div className="cols defiRules">
        <div className="col"><h3>Earn</h3><p>Faucet +10 · daily check-in +100 · swap 1 per $100 · add LP 1 per $50.</p></div>
        <div className="col"><h3>Accrue daily</h3><p>Staked shares 1 per $100 · LP 1 per $50 · vault 1 per $200.</p></div>
        <div className="col"><h3>Claim</h3><p>Accrued points bank on any action, or hit Claim accrued points.</p></div>
      </div>
      {board.length ? <div className="tblWrap"><table className="tbl">
        <thead><tr><th>Rank</th><th>Wallet</th><th className="right">Points</th></tr></thead>
        <tbody>{board.slice(0, 25).map((r, i) => <tr key={r.addr} className={account && r.addr.toLowerCase() === account.toLowerCase() ? 'myRow' : ''}>
          <td>{i + 1}</td><td className="mono">{r.addr.slice(0, 8)}…{r.addr.slice(-6)}{account && r.addr.toLowerCase() === account.toLowerCase() ? ' (you)' : ''}</td>
          <td className="right"><b>{r.pts.toLocaleString()}</b></td></tr>)}</tbody>
      </table></div> : <p className="muted">No wallets yet. Claim the faucet to open the board.</p>}
    </div>}
  </section>
}
