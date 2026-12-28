import { useCallback, useEffect, useState, type ReactNode } from 'react'

export type DeFiTok = { symbol: string; name: string; nav_price: number; icon_url?: string; nav_price_updated_at?: string; contract_address?: string; multiplier?: number; total_supply?: number }

const DEPLOYED = '0x507302fb2a18cfd3bd240b4af5591f1a6093a021'
export const DEFI_ADDRESS = (import.meta.env.VITE_DEFI_ADDRESS as string | undefined) || DEPLOYED
const RPCS = ['https://base-sepolia-rpc.publicnode.com', 'https://sepolia.base.org']
const RPC = RPCS[0]
const SEL = {
  claimFaucet: '0x4fe15335', checkIn: '0x183ff085', swapBuy: '0x102f4ac8', swapSell: '0x94f39ccc',
  addLiquidity: '0x8cd81c00', removeLiquidity: '0x3950a311', stakeStock: '0x95126da1',
  unstakeStock: '0xc84d3988', vaultDeposit: '0x5729b394', vaultWithdraw: '0xfb839dda',
  claimPoints: '0x04d092c7', userInfo: '0x1959a002', userStocks: '0x54fde635',
  allPools: '0xc5c63e65', pointsPoolInfo: '0x826dd046', totalWeight: '0x96c82e57', leaderboardPage: '0x0a194ada', streakInfo: '0x02fa2178', platformFees: '0x194a4e7e', grantsPool: '0x4f41cfbe', allPrices: '0xec7221dd', seasonEndsAt: '0x1633923c', version: '0xffa1ad74',
}
const ORDER = ['AAPLc', 'AMZNc', 'ANTc', 'CRCLc', 'GOOGLc', 'INTCc', 'METAc', 'MSFTc', 'MSTRc', 'NVDAc', 'SNDKc', 'SPCXc', 'TSLAc']

const word = (n: bigint | number) => BigInt(n).toString(16).padStart(64, '0')
const addrWord = (a: string) => a.slice(2).toLowerCase().padStart(64, '0')
const toWei = (s: string) => {
  const t = s.trim().replace(/,/g, '')
  if (!/^\d*(\.\d*)?$/.test(t) || t === '' || t === '.') throw new Error('enter a plain number like 1000 or 1.5')
  const [i, f = ''] = t.split('.')
  return BigInt(i || '0') * 10n ** 18n + BigInt((f + '0'.repeat(18)).slice(0, 18) || '0')
}
const fromWei = (w: bigint) => Number(w) / 1e18
const fmtUsd = (n: number) => '$' + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtNum = (n: number, d = 4) => n.toLocaleString(undefined, { maximumFractionDigits: d })

async function ethCall(data: string): Promise<string> {
  let lastErr: Error | undefined
  for (const rpc of RPCS) {
    try {
      const r = await fetch(rpc, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: DEFI_ADDRESS, data }, 'latest'] }),
      })
      const j = await r.json()
      if (j.result) return j.result as string
      lastErr = new Error(j.error?.message || 'RPC read failed')
    } catch (e) { lastErr = e as Error }
  }
  throw lastErr || new Error('RPC read failed')
}
const NAMES_A = ['Swift','Calm','Bold','Keen','Lucky','Steady','Sharp','Brave','Quiet','Rapid']
const NAMES_B = ['Falcon','Tiger','Panda','Wolf','Otter','Eagle','Fox','Bear','Lynx','Hawk']
const displayName = (addr: string) => {
  const n = parseInt(addr.slice(2, 10), 16)
  return NAMES_A[n % 10] + ' ' + NAMES_B[Math.floor(n / 10) % 10] + ' ' + addr.slice(2, 6)
}
const avatarHue = (addr: string) => parseInt(addr.slice(2, 6), 16) % 360
const words = (hex: string) => {
  const out: bigint[] = []
  for (let i = 2; i + 64 <= hex.length; i += 64) out.push(BigInt('0x' + hex.slice(i, i + 64)))
  return out
}

type Sim = {
  usd: number; points: number; vault: number; lastFaucet: number; lastCheckIn: number
  held: Record<string, number>; staked: Record<string, number>; lp: Record<string, number>
  streak: number; platformFees: number; grantsPool: number
  stakeSince: Record<string, number>; lpSince: Record<string, number>; lastAccrual: number
  pointsCarry?: number; pointsScale100?: boolean; pointsPool?: boolean
  pools: Record<string, { usd: number; stock: number; shares: number }>
}
const emptySim = (): Sim => ({ usd: 0, points: 0, vault: 0, lastFaucet: 0, lastCheckIn: 0, held: {}, staked: {}, lp: {}, pools: {}, streak: 0, platformFees: 0, grantsPool: 0, stakeSince: {}, lpSince: {}, lastAccrual: 0 })
const CHECKIN_FEE = 0.01
const PLATFORM_BPS = 0.0025
const penaltyRate = (since: number) => { if (!since) return 0; const age = (Date.now() - since) / 86400000; return age < 7 ? 0.01 : age >= 30 ? 0 : 0.01 * (30 - age) / 23 }
const streakPoints = (day: number) => day <= 7 ? 500 : day <= 14 ? 700 : day <= 21 ? 1000 : day <= 28 ? 1400 : 2000
const fmtPts = (n: number) => Math.floor(n).toLocaleString()

export default function DeFi({ toks, account, onConnect, view, symbol, leaguePick }: { toks: DeFiTok[]; account: string; onConnect: () => void; view: 'markets' | 'portfolio' | 'asset'; symbol?: string; leaguePick?: ReactNode }) {
  const [tab, setTab] = useState<'swap' | 'lp' | 'stake'>('swap')
  const [search, setSearch] = useState('')
  const [sortKey, setSortKey] = useState<'stock' | 'nav' | 'pool'>('pool')
  const [sortDir, setSortDir] = useState(-1)
  const [mode, setMode] = useState<'onchain' | 'sim'>(() => localStorage.getItem('stonk-mode') === 'sim' ? 'sim' : 'onchain')
  useEffect(() => { localStorage.setItem('stonk-mode', mode) }, [mode])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [sel, setSel] = useState(() => { const i = symbol ? ORDER.indexOf(symbol) : -1; return i >= 0 ? i : 9 }) // NVDAc default
  useEffect(() => { if (symbol) { const i = ORDER.indexOf(symbol); if (i >= 0) setSel(i) } }, [symbol])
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
  const [streak, setStreak] = useState(0); const [nextPts, setNextPts] = useState(500)
  const [nextAt, setNextAt] = useState(0); const [expiresAt, setExpiresAt] = useState(0)
  const [platformFees, setPlatformFees] = useState(0); const [grantsPool, setGrantsPool] = useState(0)
  const [chainPrices, setChainPrices] = useState<number[]>([]); const [priceAt, setPriceAt] = useState<number[]>([])
  const [seasonEnd, setSeasonEnd] = useState(0); const [lpWei, setLpWei] = useState<bigint[]>([]); const [stakedWei, setStakedWei] = useState<bigint[]>([])
  const [faucetAt, setFaucetAt] = useState(0)
  const [poolDaily, setPoolDaily] = useState(100000); const [poolWeight, setPoolWeight] = useState(0)
  const [poolTotalWeight, setPoolTotalWeight] = useState(0); const [poolShareBps, setPoolShareBps] = useState(0); const [poolEst, setPoolEst] = useState(0)
  const [sim, setSim] = useState<Sim>(() => {
    try { const s = { ...emptySim(), ...JSON.parse(localStorage.getItem('stonk-defi-sim') || '{}') }; if (!s.pointsPool) { s.points = 0; s.pointsCarry = 0; s.lastAccrual = 0 } return s } catch { return emptySim() }
  })
  const saveSim = (s: Sim) => { setSim(s); localStorage.setItem('stonk-defi-sim', JSON.stringify(s)) }

  const refresh = useCallback(async () => {
    try {
      const pools = words(await ethCall(SEL.allPools))
      setPoolUsd(pools.slice(0, 13).map(fromWei)); setPoolStock(pools.slice(13, 26).map(fromWei))
      setPoolShares(pools.slice(26, 39).map(fromWei))
      const lb = await ethCall(SEL.leaderboardPage + word(0) + word(50))
      const w = words(lb)
      if (w.length >= 3) {
        const aOff = Number(w[0]) / 32, pOff = Number(w[1]) / 32
        const n = Number(w[aOff]); const rows: { addr: string; pts: number }[] = []
        for (let i = 0; i < n; i++) {
          const raw = lb.slice(2 + (aOff + 1 + i) * 64, 2 + (aOff + 2 + i) * 64)
          rows.push({ addr: '0x' + raw.slice(24), pts: Number(w[pOff + 1 + i]) })
        }
        setBoard(rows.sort((a, b) => b.pts - a.pts))
      }
      const ap = words(await ethCall(SEL.allPrices))
      setChainPrices(ap.slice(0, 13).map(fromWei)); setPriceAt(ap.slice(13, 26).map(x => Number(x) * 1000))
      setSeasonEnd(Number(words(await ethCall(SEL.seasonEndsAt))[0]) * 1000)
      setPlatformFees(fromWei(words(await ethCall(SEL.platformFees))[0])); setGrantsPool(fromWei(words(await ethCall(SEL.grantsPool))[0]))
      setPoolTotalWeight(fromWei(words(await ethCall(SEL.totalWeight))[0]) / 2)
      if (account) {
        const si = words(await ethCall(SEL.streakInfo + addrWord(account)))
        setStreak(Number(si[0])); setNextPts(Number(si[2]))
        setNextAt(Number(si[3]) * 1000); setExpiresAt(Number(si[4]) * 1000)
        const ui = words(await ethCall(SEL.userInfo + addrWord(account)))
        setUsd(fromWei(ui[0])); setPoints(Number(ui[1])); setPending(Number(ui[2])); setVault(fromWei(ui[3]))
        const us = words(await ethCall(SEL.userStocks + addrWord(account)))
        const pi = words(await ethCall(SEL.pointsPoolInfo + addrWord(account)))
        setPoolDaily(Number(pi[0])); setPoolWeight(fromWei(pi[1]) / 2); setPoolShareBps(Number(pi[3])); setPoolEst(Number(pi[4]))
        setHeld(us.slice(0, 13).map(fromWei)); setStaked(us.slice(13, 26).map(fromWei)); setLp(us.slice(26, 39).map(fromWei)); setLpWei(us.slice(26, 39)); setStakedWei(us.slice(13, 26)); setFaucetAt(Number(ui[4]) * 1000)
      }
    } catch (e) { setMsg('Onchain read failed: ' + ((e as Error)?.message || 'RPC error') + '. Paper mode still works.') }
  }, [account])
  useEffect(() => { refresh(); const iv = setInterval(refresh, 30000); return () => clearInterval(iv) }, [refresh])

  async function send(data: string, label: string) {
    const eth = (window as unknown as { ethereum?: { request: (a: unknown) => Promise<unknown> } }).ethereum
    if (!eth) { setMsg('No wallet detected. Install Coinbase Wallet, MetaMask or Rabby, or use Paper mode.'); return }
    setBusy(true); setMsg(label + ': waiting for wallet…')
    try {
      const acct = ((await eth.request({ method: 'eth_requestAccounts' })) as string[])[0]
      try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x14a34' }] }) }
      catch {
        await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: '0x14a34', chainName: 'Base Sepolia', rpcUrls: [RPC], nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 }, blockExplorerUrls: ['https://sepolia.basescan.org'] }] })
      }
      const h = await eth.request({ method: 'eth_sendTransaction', params: [{ from: acct, to: DEFI_ADDRESS, data }] }) as string
      setMsg(label + ' sent, waiting for receipt: https://sepolia.basescan.org/tx/' + h)
      for (let i = 0; i < 30; i++) {
        await new Promise(r => setTimeout(r, 2000))
        try {
          const rc = await eth.request({ method: 'eth_getTransactionReceipt', params: [h] }) as { status?: string } | null
          if (rc) { setMsg(label + (rc.status === '0x1' ? ' confirmed on Base Sepolia: ' : ' reverted on Base Sepolia: ') + 'https://sepolia.basescan.org/tx/' + h); break }
        } catch { /* keep polling */ }
      }
      await refresh()
    } catch (e) { setMsg(label + ' not sent: ' + ((e as Error)?.message || 'rejected')) }
    setBusy(false)
  }

  // ---- paper-mode engine, mirrors contract rules ----
  function simAccrue(s: Sim) {
    const now = Date.now()
    if (!s.lastAccrual) { s.lastAccrual = now; return }
    const days = (now - s.lastAccrual) / 86400000
    let weighted = s.vault * 0.5
    for (let i = 0; i < ORDER.length; i++) {
      const px = (toks.find(t => t.symbol === ORDER[i])?.nav_price || 0) || 0
      weighted += (s.staked[ORDER[i]] || 0) * px
      const pool = s.pools[ORDER[i]]
      if (pool && pool.shares > 0) weighted += ((pool.usd + pool.stock * px) * (s.lp[ORDER[i]] || 0) / pool.shares) * 2
    }
    // Paper mode has one participant, so a held position takes the whole
    // fixed daily pool. Onchain the same pool splits across every wallet.
    const total = (s.pointsCarry || 0) + (weighted > 0 ? 100000 * days : 0)
    s.points += Math.floor(total)
    s.pointsCarry = total - Math.floor(total)
    s.pointsPool = true
    s.lastAccrual = now
  }
  function simAct(fn: (s: Sim) => string) {
    const s: Sim = JSON.parse(JSON.stringify(sim))
    simAccrue(s)
    try { const m = fn(s); saveSim(s); setMsg('Paper mode: ' + m) }
    catch (e) { setMsg('Paper mode: ' + ((e as Error)?.message || 'failed')) }
  }
  const sym = ORDER[sel]; const price = (mode === 'onchain' && chainPrices[sel]) ? chainPrices[sel] : ((toks.find(t => t.symbol === ORDER[sel])?.nav_price || 0) || 0)
  const priceAgeH = priceAt[sel] ? (Date.now() - priceAt[sel]) / 3600000 : 0
  const simPool = sim.pools[sym] || { usd: 0, stock: 0, shares: 0 }

  const act = {
    faucet() {
      if (mode === 'onchain') return send(SEL.claimFaucet, 'Claim 10,000 paper USD')
      simAct(s => {
        if (Date.now() - s.lastFaucet < 86400000 && s.lastFaucet) throw new Error('faucet cooldown, try tomorrow')
        s.lastFaucet = Date.now(); s.usd += 10000; return 'claimed 10,000 paper USD (faucet earns no points)'
      })
    },
    checkIn() {
      if (mode === 'onchain') return send(SEL.checkIn, 'Daily check-in')
      simAct(s => {
        const now = Date.now()
        if (s.lastCheckIn && now < s.lastCheckIn + 20 * 3600000) throw new Error('already checked in, next window opens 20 hours after the last one')
        if (s.usd < CHECKIN_FEE) throw new Error('need $0.01 paper USD for the check-in fee, claim the faucet first')
        s.usd -= CHECKIN_FEE; s.platformFees = (s.platformFees || 0) + CHECKIN_FEE
        s.streak = s.lastCheckIn && now <= s.lastCheckIn + 36 * 3600000 ? (s.streak || 0) + 1 : 1
        s.lastCheckIn = now
        const pts = streakPoints(s.streak); s.points += pts
        return `checked in, streak day ${s.streak}, +${pts} points, $0.01 paper fee to platform`
      })
    },
    swap() {
      const amt = parseFloat(String(amount).replace(/,/g, '')) || 0
      if (amt <= 0) { setMsg('Enter an amount above zero.'); return }
      if (mode === 'onchain') {
        const deadline = Math.floor(Date.now() / 1000) + 600
        const minOut = side === 'buy'
          ? toWei(String(price ? amt * 0.997 / price * 0.995 : 0))
          : toWei(String(amt * price * 0.997 * 0.995))
        return side === 'buy'
          ? send(SEL.swapBuy + word(sel) + word(toWei(amount)) + word(minOut) + word(deadline), `Buy ${sym}`)
          : send(SEL.swapSell + word(sel) + word(toWei(amount)) + word(minOut) + word(deadline), `Sell ${sym}`)
      }
      simAct(s => {
        const pool = s.pools[sym] || (s.pools[sym] = { usd: 0, stock: 0, shares: 0 })
        if (side === 'buy') {
          if (s.usd < amt) throw new Error('insufficient paper USD, claim the faucet')
          const fee = amt * 0.003, shares = (amt - fee) / price
          s.usd -= amt; s.held[sym] = (s.held[sym] || 0) + shares; pool.usd += amt * 0.0005; s.platformFees = (s.platformFees || 0) + amt * PLATFORM_BPS
          return `bought ${fmtNum(shares)} ${sym} for ${fmtUsd(amt)}`
        }
        if ((s.held[sym] || 0) < amt) throw new Error('insufficient ' + sym + ' shares')
        const gross = amt * price, fee = gross * 0.003
        s.held[sym] -= amt; s.usd += gross - fee; pool.usd += gross * 0.0005; s.platformFees = (s.platformFees || 0) + gross * PLATFORM_BPS
        return `sold ${fmtNum(amt)} ${sym} for ${fmtUsd(gross - fee)}`
      })
    },
    addLp() {
      const amt = parseFloat(String(lpAmount).replace(/,/g, '')) || 0
      if (amt <= 0) { setMsg('Enter an amount above zero.'); return }
      if (mode === 'onchain') return send(SEL.addLiquidity + word(sel) + word(toWei(lpAmount)), `Add LP ${sym}`)
      simAct(s => {
        if (s.usd < amt) throw new Error('insufficient paper USD')
        const pool = s.pools[sym] || (s.pools[sym] = { usd: 0, stock: 0, shares: 0 })
        const net = amt * (1 - PLATFORM_BPS); s.platformFees = (s.platformFees || 0) + amt * PLATFORM_BPS
        const poolValue = pool.usd + pool.stock * price
        const shares = pool.shares === 0 || poolValue === 0 ? net : net * pool.shares / poolValue
        s.usd -= amt; pool.usd += net / 2; pool.stock += (net / 2) / price; pool.shares += shares
        if (!s.lp[sym]) (s.lpSince = s.lpSince || {})[sym] = Date.now()
        s.lp[sym] = (s.lp[sym] || 0) + shares
        return `added ${fmtUsd(amt)} LP to ${sym} pool`
      })
    },
    removeLp() {
      const mine = mode === 'onchain' ? (lp[sel] || 0) : (sim.lp[sym] || 0)
      if (mine <= 0) { setMsg('No LP shares in the ' + sym + ' pool yet.'); return }
      if (mode === 'onchain') return send(SEL.removeLiquidity + word(sel) + word(lpWei[sel] || 0n), `Remove LP ${sym}`)
      simAct(s => {
        const pool = s.pools[sym]; const sh = s.lp[sym] || 0
        let usdOut = pool.usd * sh / pool.shares; const stockOut = pool.stock * sh / pool.shares
        pool.usd -= usdOut; pool.stock -= stockOut; pool.shares -= sh; s.lp[sym] = 0
        const value = usdOut + stockOut * price
        const pen = value * penaltyRate((s.lpSince || {})[sym] || 0)
        s.platformFees = (s.platformFees || 0) + value * PLATFORM_BPS
        s.grantsPool = (s.grantsPool || 0) + pen
        usdOut = Math.max(0, usdOut - value * PLATFORM_BPS - pen)
        s.usd += usdOut; s.held[sym] = (s.held[sym] || 0) + stockOut
        return `removed LP: ${fmtUsd(usdOut)} + ${fmtNum(stockOut)} ${sym} (0.25% platform, ${fmtUsd(pen)} early-exit penalty to grants pool)`
      })
    },
    stake(i: number, unstake = false) {
      const s2 = ORDER[i]; const amtStr = stakeAmounts[i] || ''
      const amt = parseFloat(String(amtStr).replace(/,/g, '')) || 0
      if (amt <= 0) { setMsg('Enter a share amount for ' + s2 + '.'); return }
      if (mode === 'onchain') {
        return send((unstake ? SEL.unstakeStock : SEL.stakeStock) + word(i) + word(toWei(amtStr)),
          (unstake ? 'Unstake ' : 'Stake ') + s2)
      }
      simAct(s => {
        if (unstake) {
          if ((s.staked[s2] || 0) < amt) throw new Error('insufficient staked ' + s2)
          const px = (toks.find(t => t.symbol === ORDER[i])?.nav_price || 0) || 0, value = amt * px
          const pen = value * penaltyRate((s.stakeSince || {})[s2] || 0)
          s.platformFees = (s.platformFees || 0) + value * PLATFORM_BPS
          s.grantsPool = (s.grantsPool || 0) + pen
          s.staked[s2] -= amt; s.held[s2] = (s.held[s2] || 0) + amt * (1 - PLATFORM_BPS - penaltyRate((s.stakeSince || {})[s2] || 0))
          return `unstaked ${fmtNum(amt)} ${s2} (0.25% platform, ${fmtUsd(pen)} penalty to grants pool)`
        }
        if ((s.held[s2] || 0) < amt) throw new Error('insufficient ' + s2 + ', swap first')
        s.platformFees = (s.platformFees || 0) + amt * ((toks.find(t => t.symbol === ORDER[i])?.nav_price || 0) || 0) * PLATFORM_BPS
        if (!s.staked[s2]) (s.stakeSince = s.stakeSince || {})[s2] = Date.now()
        s.held[s2] -= amt; s.staked[s2] = (s.staked[s2] || 0) + amt * (1 - PLATFORM_BPS); return `staked ${fmtNum(amt * (1 - PLATFORM_BPS))} ${s2} net of 0.25% platform fee`
      })
    },
    vaultMove(deposit: boolean) {
      const amt = parseFloat(String(vaultAmount).replace(/,/g, '')) || 0
      if (amt <= 0) { setMsg('Enter an amount above zero.'); return }
      if (mode === 'onchain') {
        return send((deposit ? SEL.vaultDeposit : SEL.vaultWithdraw) + word(toWei(vaultAmount)),
          deposit ? 'Vault deposit' : 'Vault withdraw')
      }
      simAct(s => {
        if (deposit) {
          if (s.usd < amt) throw new Error('insufficient paper USD')
          s.platformFees = (s.platformFees || 0) + amt * PLATFORM_BPS; s.usd -= amt; s.vault += amt * (1 - PLATFORM_BPS); return `deposited ${fmtUsd(amt * (1 - PLATFORM_BPS))} to vault net of 0.25% platform fee`
        }
        if (s.vault < amt) throw new Error('insufficient vault balance')
        s.platformFees = (s.platformFees || 0) + amt * PLATFORM_BPS; s.vault -= amt; s.usd += amt * (1 - PLATFORM_BPS); return `withdrew ${fmtUsd(amt * (1 - PLATFORM_BPS))} from vault net of 0.25% platform fee`
      })
    },
    claimPoints() {
      if (mode === 'onchain') return send(SEL.claimPoints, 'Claim accrued points')
      simAct(() => 'accrued points banked. Held positions accrue daily, churn earns nothing.')
    },
  }

  const myUsd = mode === 'onchain' ? usd : sim.usd
  const myPoints = mode === 'onchain' ? points : sim.points
  const myVault = mode === 'onchain' ? vault : sim.vault
  const myHeld = (i: number) => mode === 'onchain' ? (held[i] || 0) : (sim.held[ORDER[i]] || 0)
  const myStaked = (i: number) => mode === 'onchain' ? (staked[i] || 0) : (sim.staked[ORDER[i]] || 0)
  const myLp = (i: number) => mode === 'onchain' ? (lp[i] || 0) : (sim.lp[ORDER[i]] || 0)
  const poolVal = (i: number) => mode === 'onchain'
    ? (poolUsd[i] || 0) + (poolStock[i] || 0) * ((toks.find(t => t.symbol === ORDER[i])?.nav_price || 0) || 0)
    : ((sim.pools[ORDER[i]]?.usd || 0) + (sim.pools[ORDER[i]]?.stock || 0) * ((toks.find(t => t.symbol === ORDER[i])?.nav_price || 0) || 0))
  const amtNum = parseFloat(String(amount).replace(/,/g, '')) || 0
  const quote = side === 'buy'
    ? `${fmtNum(price ? amtNum * 0.997 / price : 0)} ${sym} (0.30% fee: 0.25% platform, 0.05% LP pool)`
    : `${fmtUsd(amtNum * price * 0.997)} (0.30% fee: 0.25% platform, 0.05% LP pool)`

  const myStreak = mode === 'onchain' ? streak : (sim.streak || 0)
  const simNextDay = sim.lastCheckIn && Date.now() <= sim.lastCheckIn + 36 * 3600000 ? (sim.streak || 0) + 1 : 1
  const myNextPts = mode === 'onchain' ? nextPts : streakPoints(simNextDay)
  const myNextAt = mode === 'onchain' ? nextAt : (sim.lastCheckIn ? sim.lastCheckIn + 20 * 3600000 : 0)
  const myExpiresAt = mode === 'onchain' ? expiresAt : (sim.lastCheckIn ? sim.lastCheckIn + 36 * 3600000 : 0)
  const myPlatformFees = mode === 'onchain' ? platformFees : (sim.platformFees || 0)
  const myGrantsPool = mode === 'onchain' ? grantsPool : (sim.grantsPool || 0)
  const hoursLeft = (t: number) => Math.max(0, (t - Date.now()) / 3600000)
  // ---- derived values for the three views ----
  const showPos = mode === 'sim' || !!account
  const tokAt = (i: number) => toks.find(t => t.symbol === ORDER[i])
  const navOf = (i: number) => (mode === 'onchain' && chainPrices[i]) ? chainPrices[i] : (tokAt(i)?.nav_price || (toks.find(t => t.symbol === ORDER[i])?.nav_price || 0) || 0)
  const lpSharesTotal = (i: number) => mode === 'onchain' ? (poolShares[i] || 0) : (sim.pools[ORDER[i]]?.shares || 0)
  const lpValue = (i: number) => { const t = lpSharesTotal(i); return t > 0 ? poolVal(i) * myLp(i) / t : 0 }
  const stakedValue = (i: number) => myStaked(i) * navOf(i)
  const heldValue = (i: number) => myHeld(i) * navOf(i)
  const totalPools = ORDER.reduce((s, _, i) => s + poolVal(i), 0)
  const totalLpValue = ORDER.reduce((s, _, i) => s + lpValue(i), 0)
  const totalStakedValue = ORDER.reduce((s, _, i) => s + stakedValue(i), 0)
  const pointsIssued = board.reduce((s, r) => s + r.pts, 0)
  const DAILY_POOL = mode === 'onchain' ? poolDaily : 100000
  const myWeight = ORDER.reduce((sum, _s, i) => sum + lpValue(i) * 2 + stakedValue(i), 0) + myVault * 0.5
  const totalWeight = mode === 'onchain' ? poolTotalWeight : myWeight
  const mySharePct = mode === 'onchain' && account ? poolShareBps / 100 : (totalWeight > 0 ? myWeight / totalWeight * 100 : 0)
  const estPerDay = mode === 'onchain' && account ? poolEst : (totalWeight > 0 ? DAILY_POOL * myWeight / totalWeight : 0)
  const chainWeight = mode === 'onchain' && account ? poolWeight : myWeight
  const estAfter = (addWeight: number) => {
    const t = totalWeight + addWeight
    return t > 0 ? Math.max(0, DAILY_POOL * (chainWeight + addWeight) / t - estPerDay) : 0
  }
  const fmtShare = (n: number) => n >= 10 ? n.toFixed(1) : n >= 0.1 ? n.toFixed(2) : n > 0 ? n.toFixed(4) : '0'
  const fmtTs = (ms: number) => ms ? new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
  const navUpdatedMs = (i: number) => {
    const iso = tokAt(i)?.nav_price_updated_at
    const t = iso ? new Date(iso).getTime() : 0
    return t || priceAt[i] || 0
  }
  const isStale = (i: number) => { const t = navUpdatedMs(i); return t > 0 && Date.now() - t > 30 * 60 * 1000 }
  const pricePaused = mode === 'onchain' && priceAt[sel] > 0 && Date.now() - priceAt[sel] > 7 * 86400000
  const dash = '-'

  // Direct per-row exits for Portfolio. These take the row index as an
  // argument instead of reading sel or stakeAmounts state, so a click
  // cannot act on a stale selection.
  function removeLpAt(i: number) {
    const s2 = ORDER[i]
    if (myLp(i) <= 0) { setMsg('No LP shares in the ' + s2 + ' pool yet.'); return }
    if (mode === 'onchain') return send(SEL.removeLiquidity + word(i) + word(lpWei[i] || 0n), `Remove LP ${s2}`)
    const px = (toks.find(t => t.symbol === ORDER[i])?.nav_price || 0) || 0
    simAct(s => {
      const pool = s.pools[s2]; const sh = s.lp[s2] || 0
      let usdOut = pool.usd * sh / pool.shares; const stockOut = pool.stock * sh / pool.shares
      pool.usd -= usdOut; pool.stock -= stockOut; pool.shares -= sh; s.lp[s2] = 0
      const value = usdOut + stockOut * px
      const pen = value * penaltyRate((s.lpSince || {})[s2] || 0)
      s.platformFees = (s.platformFees || 0) + value * PLATFORM_BPS
      s.grantsPool = (s.grantsPool || 0) + pen
      usdOut = Math.max(0, usdOut - value * PLATFORM_BPS - pen)
      s.usd += usdOut; s.held[s2] = (s.held[s2] || 0) + stockOut
      return `removed LP: ${fmtUsd(usdOut)} + ${fmtNum(stockOut)} ${s2} (0.25% platform, ${fmtUsd(pen)} early-exit penalty to grants pool)`
    })
  }
  function unstakeAll(i: number) {
    const s2 = ORDER[i]
    if (myStaked(i) <= 0) { setMsg('No staked ' + s2 + ' shares yet.'); return }
    if (mode === 'onchain') return send(SEL.unstakeStock + word(i) + word(stakedWei[i] || 0n), 'Unstake ' + s2)
    const amt = sim.staked[s2] || 0
    simAct(s => {
      const px = (toks.find(t => t.symbol === ORDER[i])?.nav_price || 0) || 0, value = amt * px
      const pen = value * penaltyRate((s.stakeSince || {})[s2] || 0)
      s.platformFees = (s.platformFees || 0) + value * PLATFORM_BPS
      s.grantsPool = (s.grantsPool || 0) + pen
      s.staked[s2] = 0; s.held[s2] = (s.held[s2] || 0) + amt * (1 - PLATFORM_BPS - penaltyRate((s.stakeSince || {})[s2] || 0))
      return `unstaked ${fmtNum(amt)} ${s2} (0.25% platform, ${fmtUsd(pen)} penalty to grants pool)`
    })
  }
  const penaltyCell = (i: number, kind: 'lp' | 'stake') => {
    if (mode !== 'sim') return '1% before day 7, 0% at day 30'
    const since = kind === 'lp' ? (sim.lpSince || {})[ORDER[i]] || 0 : (sim.stakeSince || {})[ORDER[i]] || 0
    return (penaltyRate(since) * 100).toFixed(2) + '% if you exit today'
  }
  function exportCsv() {
    const rows = [['wallet', 'mode', 'points', 'pending', 'streak', 'paper_usd', 'vault_usd'],
      [account || 'paper-mode', mode, String(myPoints), String(mode === 'onchain' ? pending : 0), String(myStreak), String(myUsd), String(myVault)]]
    const blob = new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
    a.download = 'stonk-wars-points.csv'; a.click(); URL.revokeObjectURL(a.href)
  }
  function copyShare() {
    const text = `STONK WARS testnet: streak day ${myStreak}, ${myPoints} activity points on Base Sepolia. Paper only, points promise nothing. https://dogsme.github.io/stonk-wars/#/app/portfolio`
    if (!navigator.clipboard) { setMsg('Copy is unavailable in this browser. Share text: ' + text); return }
    navigator.clipboard.writeText(text).then(() => setMsg('Share text copied.')).catch(() => setMsg('Copy failed. Share text: ' + text))
  }

  const sortBy = (k: 'stock' | 'nav' | 'pool') => {
    if (k === sortKey) setSortDir(d => -d)
    else { setSortKey(k); setSortDir(k === 'stock' ? 1 : -1) }
  }
  const arrow = (k: 'stock' | 'nav' | 'pool') => sortKey === k ? (sortDir > 0 ? ' ↑' : ' ↓') : ''
  const marketRows = ORDER.map((s, i) => ({ s, i, tok: tokAt(i) }))
    .filter(r => r.tok && (r.s + ' ' + (r.tok?.name || '')).toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => {
      const v = sortKey === 'stock' ? a.s.localeCompare(b.s)
        : sortKey === 'nav' ? navOf(a.i) - navOf(b.i)
        : poolVal(a.i) - poolVal(b.i)
      return v * sortDir
    })

  const modeBar = <div className="defiBar">
    <div className="defiMode" role="tablist" aria-label="Mode">
      <button className={mode === 'onchain' ? 'active' : ''} onClick={() => setMode('onchain')}>Onchain</button>
      <button className={mode === 'sim' ? 'active' : ''} onClick={() => setMode('sim')}>Paper mode</button>
    </div>
    <span className="netLabel">{mode === 'onchain' ? 'Base Sepolia testnet' : 'Paper mode, balances on this device only'}</span>
    <button className="btn btnGhost btnSm" onClick={refresh}>Refresh</button>
  </div>
  const connectStrip = <div className="posStrip">
    <span>Connect a wallet to see your positions.</span>
    <button className="btn btnAccent btnSm" onClick={onConnect}>Connect wallet</button>
    <span className="defiSub">You need a little Base Sepolia ETH for gas. Free faucets are listed at <a href="https://docs.base.org/get-started/get-funds" target="_blank" rel="noreferrer">docs.base.org</a>. No faucet should ask for your private key.</span>
  </div>
  const smallPrint = <p className="defiSub defiSmallPrint">Paper USD and paper shares on Base Sepolia testnet. They have no monetary value and are not securities. Points rank activity. They do not promise a token or money.</p>
  const stockSelect = <select className="defiSelect" value={sel} aria-label="Select stock"
    onChange={e => { const i = +e.target.value; setSel(i); location.hash = '#/app/asset/' + ORDER[i] }}>
    {ORDER.map((sym2, i) => <option key={sym2} value={i}>{sym2} · ${navOf(i).toFixed(2)}</option>)}
  </select>

  const leaderboard = <div className="panel defiPanel">
    <div className="defiHeadRow"><h3>Points leaderboard</h3>
      <button className="btn btnGhost btnSm" onClick={exportCsv}>Export points CSV</button></div>
    <p className="muted">Live from the Base Sepolia contract, sorted by points including pending accrual. Held positions split a fixed pool of {DAILY_POOL.toLocaleString()} points per day, pro-rata by weight: LP 2x, stake 1x, vault 0.5x. More total weight means fewer points per dollar. Check-in streaks are separate. Faucet claims and swaps earn no points. {pointsIssued.toLocaleString()} points on the board so far.</p>
    {board.length ? <div className="tblWrap"><table className="tbl">
      <thead><tr><th>Rank</th><th>Wallet</th><th className="right">Points</th></tr></thead>
      <tbody>{board.slice(0, 25).map((r, i) => <tr key={r.addr} className={account && r.addr.toLowerCase() === account.toLowerCase() ? 'myRow' : ''}>
        <td>{i + 1}</td><td><span className="defiAvatar" style={{ background: `hsl(${avatarHue(r.addr)} 55% 45%)` }} aria-hidden="true">{displayName(r.addr).slice(0, 1)}</span><b>{displayName(r.addr)}</b> <span className="mono">{r.addr.slice(0, 6)}…{r.addr.slice(-4)}</span>{account && r.addr.toLowerCase() === account.toLowerCase() ? ' (you)' : ''}</td>
        <td className="right"><b>{r.pts.toLocaleString()}</b></td></tr>)}</tbody>
    </table></div> : <p className="muted">No wallets on the board yet.</p>}
  </div>

  let body: ReactNode = null

  if (view === 'markets') {
    body = <>
      <h2 className="defiTitle">Markets</h2>
      <div className="stats defiStats">
        <div><b>{fmtUsd(totalPools)}</b><span>Total in pools (paper USD)</span></div>
        <div><b>{showPos ? fmtUsd(totalStakedValue) : dash}</b><span>Your staked value (paper USD)</span></div>
        <div><b>{showPos ? fmtUsd(myVault) : dash}</b><span>Your vault (paper USD)</span></div>
        <div><b>{DAILY_POOL.toLocaleString()}</b><span>Points pool per day, split by weight</span></div>
      </div>
      {showPos ? <div className="posStrip">
        <span><small>Balance</small><b>{fmtUsd(myUsd)}</b></span>
        <span><small>LP value</small><b>{fmtUsd(totalLpValue)}</b></span>
        <span><small>Staked value</small><b>{fmtUsd(totalStakedValue)}</b></span>
        <span><small>Vault</small><b>{fmtUsd(myVault)}</b></span>
        <span><small>Points</small><b>{myPoints.toLocaleString()}{mode === 'onchain' && pending > 0 ? ` +${pending} pending` : ''}</b></span>
        <span className="defiRow">
          <button className="btn btnGhost btnSm" disabled={busy} onClick={act.claimPoints}>Claim points</button>
          <button className="btn btnAccent btnSm" disabled={busy} onClick={act.faucet}>Get paper USD</button>
        </span>
      </div> : connectStrip}
      <p className="vaultLine">Daily pool {DAILY_POOL.toLocaleString()} points, split pro-rata by weight. Your share {showPos ? fmtShare(mySharePct) + '%' : dash}, about {showPos ? fmtPts(estPerDay) : dash} points/day at the current total weight. Vault weight 0.5x. <a href="#/app/portfolio">Deposit or withdraw in Portfolio</a></p>
      <input className="search defiSearch" type="search" placeholder="Search symbol or name" aria-label="Search stocks"
        value={search} onChange={e => setSearch(e.target.value)} />
      <div className="tblWrap"><table className="tbl defiTbl">
        <thead><tr>
          <th aria-sort={sortKey === 'stock' ? (sortDir > 0 ? 'ascending' : 'descending') : undefined}><button type="button" className="sortBtn" onClick={() => sortBy('stock')}>Stock{arrow('stock')}</button></th>
          <th className="right" aria-sort={sortKey === 'nav' ? (sortDir > 0 ? 'ascending' : 'descending') : undefined}><button type="button" className="sortBtn" onClick={() => sortBy('nav')}>NAV{arrow('nav')}</button></th>
          <th className="right" aria-sort={sortKey === 'pool' ? (sortDir > 0 ? 'ascending' : 'descending') : undefined}><button type="button" className="sortBtn" onClick={() => sortBy('pool')}>Pool (paper USD){arrow('pool')}</button></th>
          <th className="right">LP points</th>
          <th className="right">Stake points</th>
          <th className="right">Your position</th>
          <th></th>
        </tr></thead>
        <tbody>
          {marketRows.map(({ s, i, tok }) => {
            const pos = lpValue(i) + stakedValue(i)
            return <tr key={s} className="clickable" onClick={() => { location.hash = '#/app/asset/' + s }}>
              <td>{tok?.icon_url && <img className="ico" src={tok.icon_url} alt="" loading="lazy" decoding="async" width="20" height="20" />}<b>{s}</b> {tok?.name}</td>
              <td className="right">${navOf(i).toFixed(2)}{isStale(i) && <em className="stale"> stale</em>}
                <small className="defiSub">{navUpdatedMs(i) ? 'updated ' + fmtTs(navUpdatedMs(i)) : 'update time unknown'}</small></td>
              <td className="right">{fmtUsd(poolVal(i))}</td>
              <td className="right">2x</td>
              <td className="right">1x</td>
              <td className="right">{showPos && pos > 0
                ? <>{fmtUsd(pos)}<small className="defiSub">about {fmtPts(myWeight > 0 ? estPerDay * (lpValue(i) * 2 + stakedValue(i)) / myWeight : 0)} points/day at current share</small></>
                : dash}</td>
              <td className="right"><a className="tradeLink" href={'#/app/asset/' + s} onClick={e => e.stopPropagation()}>Trade</a></td>
            </tr>
          })}
          {!marketRows.length && <tr><td colSpan={7}>No stocks match "{search}".</td></tr>}
        </tbody>
      </table></div>
      {leaderboard}
      {smallPrint}
    </>
  } else if (view === 'asset') {
    const tok = tokAt(sel)
    body = <>
      <a className="backLink" href="#/app">← Markets</a>
      {!showPos && connectStrip}
      <div className="assetLayout">
        <div className="assetData">
          <h2 className="defiTitle">{tok?.icon_url && <img className="ico" src={tok.icon_url} alt="" loading="lazy" decoding="async" width="28" height="28" />}{sym} <span className="assetName">{tok?.name || ''}</span></h2>
          <p className="assetNav">${price.toFixed(2)}{isStale(sel) && <em className="stale"> stale</em>}</p>
          <p className="defiSub">NAV{navUpdatedMs(sel) ? ' updated ' + fmtTs(navUpdatedMs(sel)) : ' update time unknown'}
            {priceAt[sel] ? ` · onchain price set ${priceAgeH.toFixed(1)}h ago` : ''}. NAV history is on the League tab market record.</p>
          <div className="panel defiPanel">
            <h3>Pool</h3>
            <dl className="kvList">
              <div><dt>Pool value (paper USD)</dt><dd>{fmtUsd(poolVal(sel))}</dd></div>
              <div><dt>USD reserve</dt><dd>{fmtUsd(mode === 'onchain' ? (poolUsd[sel] || 0) : simPool.usd)}</dd></div>
              <div><dt>Stock reserve</dt><dd>{fmtNum(mode === 'onchain' ? (poolStock[sel] || 0) : simPool.stock)} {sym}</dd></div>
              <div><dt>LP shares outstanding</dt><dd>{fmtNum(lpSharesTotal(sel), 2)}</dd></div>
            </dl>
            <h3>Your position</h3>
            {showPos ? <dl className="kvList">
              <div><dt>Held</dt><dd>{fmtNum(myHeld(sel))} {sym} · {fmtUsd(heldValue(sel))}</dd></div>
              <div><dt>Staked</dt><dd>{fmtNum(myStaked(sel))} {sym} · {fmtUsd(stakedValue(sel))}</dd></div>
              <div><dt>LP</dt><dd>{fmtNum(myLp(sel), 2)} shares · {fmtUsd(lpValue(sel))}</dd></div>
            </dl> : <p className="muted">No position shown until a wallet is connected.</p>}
            {(tok?.multiplier !== undefined || tok?.total_supply !== undefined) && <>
              <h3>Token record</h3>
              <dl className="kvList">
                {tok?.multiplier !== undefined && <div><dt>Multiplier</dt><dd>{tok.multiplier.toFixed(6)}</dd></div>}
                {tok?.total_supply !== undefined && <div><dt>Tokens outstanding</dt><dd>{Math.round(tok.total_supply).toLocaleString()}</dd></div>}
                {tok?.total_supply !== undefined && <div><dt>Float at NAV</dt><dd>{fmtUsd(tok.total_supply * (tok.nav_price || 0))}</dd></div>}
              </dl>
            </>}
            <p className="defiLinks">
              {tok?.contract_address && <a href={`https://basescan.org/token/${tok.contract_address}`} target="_blank" rel="noreferrer">Contract on Basescan (Base mainnet)</a>}
              <a href={`https://api.coinbase.com/v1/tokenized-stocks/prospectus/${sym}.pdf`} target="_blank" rel="noreferrer">Prospectus (PDF)</a>
              <a href={`https://sepolia.basescan.org/address/${DEFI_ADDRESS}`} target="_blank" rel="noreferrer">DeFi contract (Base Sepolia)</a>
            </p>
          </div>
          {smallPrint}
        </div>
        <div className="actionPanel panel defiPanel">
          {stockSelect}
          <nav className="tabs defiTabs" aria-label="Action">
            {(['swap', 'lp', 'stake'] as const).map(t =>
              <button key={t} type="button" className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
                {t === 'lp' ? 'LP' : t[0].toUpperCase() + t.slice(1)}</button>)}
          </nav>
          {pricePaused && <p className="defiNote">Price is older than 7 days. Swap, LP and stake are paused for this stock.</p>}
          {tab === 'swap' && <div className="defiForm">
            <div className="defiMode">
              <button className={side === 'buy' ? 'active' : ''} onClick={() => setSide('buy')}>Buy</button>
              <button className={side === 'sell' ? 'active' : ''} onClick={() => setSide('sell')}>Sell</button>
            </div>
            <label>{side === 'buy' ? 'Paper USD amount' : sym + ' shares'}
              <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
            <div className="defiQuote">You receive about <b>{quote}</b>
              <small>NAV ${price.toFixed(2)} · you hold {fmtNum(myHeld(sel))} {sym} · {fmtUsd(myUsd)} paper USD</small>
              <small>Fee 0.30%. Platform 0.25%, pool 0.05%. Swaps earn no points.</small></div>
            <button className="btn btnAccent btnBlock" disabled={busy || pricePaused} onClick={act.swap}>
              {side === 'buy' ? `Buy ${sym}` : `Sell ${sym}`}{mode === 'sim' ? ' (paper)' : ''}</button>
          </div>}
          {tab === 'lp' && <div className="defiForm">
            <label>Paper USD to add<input inputMode="decimal" value={lpAmount} onChange={e => setLpAmount(e.target.value)} /></label>
            <div className="defiQuote">{sym} pool value <b>{fmtUsd(poolVal(sel))}</b>
              <small>your LP shares {fmtNum(myLp(sel), 2)} · value {fmtUsd(lpValue(sel))} · weight 2x in the daily pool</small>
              <small>Add {fmtUsd(parseFloat(lpAmount) || 0)} LP for about {fmtPts(estAfter((parseFloat(lpAmount) || 0) * 0.9975 * 2))} more points/day at the current total weight. The pool stays {DAILY_POOL.toLocaleString()} a day, so your rate falls as others add weight.</small>
              <small>Platform takes 0.25% on add and remove. Early exit penalty: 1% before day 7, 0% at day 30, paid to the grants pool.</small></div>
            <button className="btn btnAccent btnBlock" disabled={busy || pricePaused} onClick={act.addLp}>Add liquidity{mode === 'sim' ? ' (paper)' : ''}</button>
            <button className="btn btnGhost btnBlock" disabled={busy} onClick={() => removeLpAt(sel)}>Remove all my LP</button>
          </div>}
          {tab === 'stake' && <div className="defiForm">
            <div className="defiQuote">Held <b>{fmtNum(myHeld(sel))} {sym}</b>
              <small>staked {fmtNum(myStaked(sel))} {sym} · value {fmtUsd(stakedValue(sel))} · weight 1x in the daily pool</small>
              <small>Stake weight is 1x. The amount below adds about {fmtPts(estAfter((parseFloat(stakeAmounts[sel] || '0') || 0) * price * 0.9975))} points/day at the current total weight.</small>
              <small>Platform takes 0.25% on stake and unstake. Early exit penalty: 1% before day 7, 0% at day 30, paid to the grants pool.</small></div>
            <label>{sym} shares<input inputMode="decimal" placeholder="0.0" aria-label={'Shares of ' + sym}
              value={stakeAmounts[sel] || ''} onChange={e => setStakeAmounts({ ...stakeAmounts, [sel]: e.target.value })} /></label>
            <button className="btn btnAccent btnBlock" disabled={busy || pricePaused} onClick={() => act.stake(sel)}>Stake{mode === 'sim' ? ' (paper)' : ''}</button>
            <button className="btn btnGhost btnBlock" disabled={busy} onClick={() => act.stake(sel, true)}>Unstake</button>
          </div>}
        </div>
      </div>
    </>
  } else {
    const heldRows = ORDER.map((s, i) => ({ s, i })).filter(r => myHeld(r.i) > 0)
    const posRows = ORDER.flatMap((s, i) => [
      ...(myLp(i) > 0 ? [{ s, i, kind: 'lp' as const, value: lpValue(i), perDay: myWeight > 0 ? estPerDay * lpValue(i) * 2 / myWeight : 0 }] : []),
      ...(myStaked(i) > 0 ? [{ s, i, kind: 'stake' as const, value: stakedValue(i), perDay: myWeight > 0 ? estPerDay * stakedValue(i) / myWeight : 0 }] : []),
    ])
    const steps = [
      ['Claim the faucet', mode === 'onchain' ? faucetAt > 0 : sim.lastFaucet > 0],
      ['Daily check-in', myStreak > 0],
      ['First swap', ORDER.some((_, i) => myHeld(i) > 0 || myStaked(i) > 0)],
      ['First LP position', ORDER.some((_, i) => myLp(i) > 0)],
    ] as [string, boolean][]
    body = <>
      <h2 className="defiTitle">Portfolio</h2>
      {!showPos && connectStrip}
      <div className="panel defiPanel">
        <div className="defiHeadRow"><h3>Balances</h3>
          <button className="btn btnAccent btnSm" disabled={busy} onClick={act.faucet}>Get paper USD</button></div>
        <dl className="kvList">
          <div><dt>Paper USD</dt><dd>{showPos ? fmtUsd(myUsd) : dash}</dd></div>
          <div><dt>Vault (paper USD)</dt><dd>{showPos ? fmtUsd(myVault) : dash}</dd></div>
        </dl>
        <p className="defiSub">Faucet pays 10,000 paper USD once a day. It earns no points.</p>
        {showPos && heldRows.length ? <div className="tblWrap"><table className="tbl defiTbl">
          <thead><tr><th>Stock</th><th className="right">Shares held</th><th className="right">NAV</th><th className="right">Value (paper USD)</th></tr></thead>
          <tbody>{heldRows.map(({ s, i }) => <tr key={s} className="clickable" onClick={() => { location.hash = '#/app/asset/' + s }}>
            <td>{tokAt(i)?.icon_url && <img className="ico" src={tokAt(i)?.icon_url} alt="" loading="lazy" decoding="async" width="20" height="20" />}<b>{s}</b> {tokAt(i)?.name}</td>
            <td className="right">{fmtNum(myHeld(i))}</td>
            <td className="right">${navOf(i).toFixed(2)}{isStale(i) && <em className="stale"> stale</em>}</td>
            <td className="right">{fmtUsd(heldValue(i))}</td></tr>)}</tbody>
        </table></div> : <p className="muted">{showPos ? 'No shares yet.' : 'Connect a wallet to see your shares.'}</p>}
      </div>
      <div className="panel defiPanel">
        <h3>Positions</h3>
        {showPos && posRows.length ? <div className="tblWrap"><table className="tbl defiTbl">
          <thead><tr><th>Stock</th><th>Type</th><th className="right">Value (paper USD)</th><th className="right">Points per day</th><th>Exit penalty</th><th></th></tr></thead>
          <tbody>{posRows.map(r => <tr key={r.s + r.kind}>
            <td><b>{r.s}</b></td>
            <td>{r.kind === 'lp' ? 'LP' : 'Staked'}</td>
            <td className="right">{fmtUsd(r.value)}</td>
            <td className="right">about {fmtPts(r.perDay)} points/day</td>
            <td>{penaltyCell(r.i, r.kind)}</td>
            <td className="right">{r.kind === 'lp'
              ? <button className="btn btnGhost btnSm" disabled={busy} onClick={() => removeLpAt(r.i)}>Remove</button>
              : <button className="btn btnGhost btnSm" disabled={busy} onClick={() => unstakeAll(r.i)}>Unstake</button>}</td>
          </tr>)}</tbody>
        </table></div> : <p className="muted">{showPos ? 'No LP or staked positions yet.' : 'Connect a wallet to see your positions.'}</p>}
        <p className="defiSub">Exit penalty goes to the grants pool, not the platform. Platform takes 0.25% on exit.</p>
      </div>
      <div className="panel defiPanel">
        <h3>Paper USD vault</h3>
        <p className="muted">Vault weight is 0.5x in the fixed {DAILY_POOL.toLocaleString()} points per day pool. Deposit {fmtUsd(parseFloat(vaultAmount) || 0)} for about {fmtPts(estAfter((parseFloat(vaultAmount) || 0) * 0.9975 * 0.5))} more points/day at the current total weight. Platform takes 0.25% on deposit and withdraw. No lockup, and no yield in money, points only.</p>
        <div className="defiForm">
          <label>Paper USD amount<input inputMode="decimal" value={vaultAmount} onChange={e => setVaultAmount(e.target.value)} /></label>
          <div className="defiQuote">In vault <b>{showPos ? fmtUsd(myVault) : dash}</b>
            <small>wallet paper USD {showPos ? fmtUsd(myUsd) : dash}</small></div>
          <div className="defiRow">
            <button className="btn btnAccent" disabled={busy} onClick={() => act.vaultMove(true)}>Deposit</button>
            <button className="btn btnGhost" disabled={busy} onClick={() => act.vaultMove(false)}>Withdraw</button>
          </div>
        </div>
      </div>
      <div className="panel defiPanel">
        <div className="defiHeadRow"><h3>Points</h3>
          <span className="defiRow">
            <button className="btn btnGhost btnSm" onClick={exportCsv}>Export points CSV</button>
            <button className="btn btnGhost btnSm" onClick={copyShare}>Copy share text</button>
          </span></div>
        <dl className="kvList">
          <div><dt>Banked points</dt><dd>{showPos ? myPoints.toLocaleString() : dash}</dd></div>
          <div><dt>Pending points</dt><dd>{mode === 'onchain' ? (showPos ? pending.toLocaleString() : dash) : 'banked on each action'}</dd></div>
          <div><dt>Daily points pool</dt><dd>{DAILY_POOL.toLocaleString()} points, split pro-rata by weight</dd></div>
          <div><dt>Your pool share</dt><dd>{showPos ? fmtShare(mySharePct) + '% of total weight' : dash}</dd></div>
          <div><dt>Earning now</dt><dd>{showPos ? `about ${fmtPts(estPerDay)} points/day at the current total weight` : dash}</dd></div>
          <div><dt>Platform fees collected (paper)</dt><dd>{fmtUsd(myPlatformFees)}</dd></div>
          <div><dt>Grants pool from exit penalties (paper)</dt><dd>{fmtUsd(myGrantsPool)}</dd></div>
        </dl>
        <div className="defiRow">
          <button className="btn btnGhost btnSm" disabled={busy} onClick={act.claimPoints}>Claim points</button>
        </div>
        <p className="checkRow">Check-in streak day {myStreak}. Next check-in pays {myNextPts} points and costs a $0.01 paper USD fee.
          {' '}{myNextAt && Date.now() < myNextAt ? `Next window opens in ${hoursLeft(myNextAt).toFixed(1)}h.` : 'Window is open now.'}
          {myExpiresAt && Date.now() < myExpiresAt ? ` Streak expires in ${hoursLeft(myExpiresAt).toFixed(1)}h.` : ''}
          {' '}Miss the 36 hour window and the streak resets to day 1. Banked points stay yours.</p>
        {showPos && myUsd < CHECKIN_FEE && <p className="defiNote">You need $0.01 paper USD for the check-in fee. Claim the faucet first.</p>}
        <button className="btn btnSm" disabled={busy} onClick={act.checkIn}>Check in</button>
        <p className="defiSub">Status: contract on Base Sepolia · season ends {seasonEnd ? new Date(seasonEnd).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'loading'} · {board.length} wallets on the leaderboard.
          {' '}<a href="#/docs/points">Points season rules</a> · <a href="#/docs/feedback">Feedback or idea</a> · <a href="#/docs/ideas">Community ideas</a></p>
      </div>
      <div className="panel defiPanel">
        <h3>Getting started</h3>
        <ol className="defiChecklist">{steps.map(([label, ok]) =>
          <li key={label} className={ok ? 'done' : ''}>{ok ? 'Done: ' : 'Next: '}{label}</li>)}</ol>
      </div>
      {leaguePick}
      {smallPrint}
    </>
  }

  return <section className="block blockApp" id="defi">
    {modeBar}
    {mode === 'sim' && <p className="defiNote">Paper mode: balances stay in this browser. No wallet, no gas, no transaction, and points here do not count on the leaderboard. Switch to Onchain to record activity on Base Sepolia.</p>}
    {msg && <p className="tx defiMsg" role="status">{msg}</p>}
    {body}
  </section>
}
