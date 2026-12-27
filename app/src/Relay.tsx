import { useCallback, useEffect, useRef, useState } from 'react'

// Platform fee config. One place only. 25 bps = 0.25% of the input amount,
// collected by Relay as an app fee and accrued to this recipient.
// Testnet recipient is the platform agent wallet (owner decision 27 Dec 2026).
// The owner sets the mainnet recipient before mainnet opens.
export const PLATFORM_FEE_BPS = '25'
export const PLATFORM_FEE_RECIPIENT = '0xd82053F880a6495C554D6565Cfe50c7a325Ac897'

const TESTNET_API = 'https://api.testnets.relay.link'
const NATIVE = '0x0000000000000000000000000000000000000000'
const CHAINS = [
  { id: 84532, name: 'Base Sepolia', hex: '0x14a34' },
  { id: 11155111, name: 'Sepolia', hex: '0xaa36a7' },
] as const

type Fee = { amountFormatted?: string; amountUsd?: string; currency?: { symbol?: string } }
type Quote = {
  requestId?: string
  steps?: { id: string; action?: string; items?: { status?: string; data?: { to?: string; data?: string; value?: string; chainId?: number } }[] }[]
  fees?: Record<string, Fee>
  details?: {
    currencyIn?: { amountFormatted?: string; amountUsd?: string; currency?: { symbol?: string } }
    currencyOut?: { amountFormatted?: string; amountUsd?: string; minimumAmount?: string; currency?: { symbol?: string } }
    totalImpact?: { usd?: string; percent?: string }
    timeEstimate?: number
  }
}

const toWei = (s: string) => {
  const t = s.trim()
  if (!/^\d*(\.\d*)?$/.test(t) || t === '' || t === '.') throw new Error('Enter an amount like 0.01')
  const [i, f = ''] = t.split('.')
  return (BigInt(i || '0') * 10n ** 18n + BigInt((f + '0'.repeat(18)).slice(0, 18) || '0')).toString()
}
const fromWei = (w?: string) => w ? (Number(BigInt(w)) / 1e18).toFixed(6).replace(/0+$/, '').replace(/\.$/, '') : '-'
const short = (a: string) => a.slice(0, 6) + '...' + a.slice(-4)

export default function Relay({ account, onConnect }: { account: string; onConnect: () => void }) {
  const [from, setFrom] = useState(84532)
  const [to, setTo] = useState(11155111)
  const [amount, setAmount] = useState('0.01')
  const [quote, setQuote] = useState<Quote | null>(null)
  const [quotedAt, setQuotedAt] = useState(0)
  const [state, setState] = useState<'idle' | 'quoting' | 'review' | 'sending' | 'tracking' | 'done' | 'error'>('idle')
  const [msg, setMsg] = useState('')
  const [txHash, setTxHash] = useState('')
  const [status, setStatus] = useState('')
  const timer = useRef<number | undefined>(undefined)

  const fromChain = CHAINS.find(c => c.id === from)!
  const toChain = CHAINS.find(c => c.id === to)!
  const user = account || '0x000000000000000000000000000000000000dEaD'

  const getQuote = useCallback(async () => {
    setState('quoting'); setMsg(''); setQuote(null)
    try {
      const wei = toWei(amount)
      if (BigInt(wei) === 0n) throw new Error('Amount is zero. Relay needs an amount above the route fees.')
      const r = await fetch(TESTNET_API + '/quote', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          user, recipient: user,
          originChainId: from, destinationChainId: to,
          originCurrency: NATIVE, destinationCurrency: NATIVE,
          amount: wei, tradeType: 'EXACT_INPUT',
          appFees: [{ recipient: PLATFORM_FEE_RECIPIENT, fee: PLATFORM_FEE_BPS }],
        }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.message || j.error || ('Relay quote failed, HTTP ' + r.status))
      if (!j.steps?.length) throw new Error('Relay returned no route for this pair and amount.')
      setQuote(j); setQuotedAt(Date.now()); setState('review')
    } catch (e) {
      setState('error')
      setMsg((e as Error).message || 'Quote failed. Check the amount and try again.')
    }
  }, [amount, from, to, user])

  useEffect(() => { setQuote(null); if (state === 'review') setState('idle') }, [amount, from, to]) // eslint-disable-line
  useEffect(() => () => window.clearInterval(timer.current), [])

  async function execute() {
    if (!quote || !account) return
    if (Date.now() - quotedAt > 60000) { setMsg('Quote is older than 60 seconds. Get a fresh quote first.'); setState('error'); return }
    const eth = (window as unknown as { ethereum?: { request: (a: unknown) => Promise<unknown> } }).ethereum
    if (!eth) { setState('error'); setMsg('No wallet detected in this browser.'); return }
    setState('sending'); setMsg('')
    try {
      try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: fromChain.hex }] }) }
      catch { throw new Error('Wallet is not on ' + fromChain.name + '. Switch chain in your wallet, then try again.') }
      const item = quote.steps?.[0]?.items?.[0]?.data
      if (!item?.to || !item.data) throw new Error('Quote has no transaction step to sign.')
      const hash = await eth.request({
        method: 'eth_sendTransaction',
        params: [{ from: account, to: item.to, data: item.data, value: '0x' + BigInt(item.value || '0').toString(16) }],
      }) as string
      setTxHash(hash); setState('tracking'); setStatus('waiting')
      const rid = quote.requestId
      if (rid) {
        timer.current = window.setInterval(async () => {
          try {
            const r = await fetch(TESTNET_API + '/intents/status?requestId=' + rid)
            const j = await r.json()
            const s = j.status || j.state || ''
            if (s) setStatus(s)
            if (s === 'success' || s === 'completed') { window.clearInterval(timer.current); setState('done') }
            if (s === 'failure' || s === 'failed' || s === 'refund') { window.clearInterval(timer.current); setState('error'); setMsg('Relay reported status: ' + s) }
          } catch { /* keep polling */ }
        }, 4000)
      }
    } catch (e) {
      setState('error')
      setMsg('Transaction not sent: ' + ((e as Error).message || 'rejected in wallet'))
    }
  }

  const f = quote?.fees || {}
  const feeRow = (label: string, fee?: Fee) => fee?.amountFormatted && Number(fee.amountFormatted) > 0
    ? <div className="relayRow" key={label}><span>{label}</span><b>{fee.amountFormatted} {fee.currency?.symbol || 'ETH'}{fee.amountUsd ? ' ($' + Number(fee.amountUsd).toFixed(4) + ')' : ''}</b></div> : null

  return <section className="block blockApp">
    <div className="blockHead"><h2>Swap and bridge</h2></div>
    <p className="blockSub">Routes and quotes come from Relay. Testnet only for now: Base Sepolia and Sepolia, native ETH. Relay testnets have no real DEX liquidity, so routes here are bridge routes. On testnet the platform fee goes to the platform agent wallet. Mainnet stays off, and the owner sets the mainnet fee recipient before it opens.</p>

    <div className="relayGrid">
      <div className="panel relayPanel">
        <label className="relayLabel">From
          <select value={from} onChange={e => setFrom(Number(e.target.value))} aria-label="Origin chain">
            {CHAINS.map(c => <option key={c.id} value={c.id}>{c.name} - ETH</option>)}
          </select>
        </label>
        <label className="relayLabel">Amount (ETH)
          <input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" aria-label="Amount in ETH" />
        </label>
        <button type="button" className="btn btnGhost btnSm" onClick={() => { setFrom(to); setTo(from) }}>Switch direction</button>
        <label className="relayLabel">To
          <select value={to} onChange={e => setTo(Number(e.target.value))} aria-label="Destination chain">
            {CHAINS.map(c => <option key={c.id} value={c.id}>{c.name} - ETH</option>)}
          </select>
        </label>
        <p className="muted">Recipient: {account ? short(account) + ' (your wallet)' : 'your wallet, after you connect'}. Platform fee 0.25% of the input, taken by Relay as an app fee to the platform agent wallet {short(PLATFORM_FEE_RECIPIENT)} on testnet. The owner sets the mainnet recipient before mainnet opens.</p>
        <button className="btn btnAccent btnLg" disabled={state === 'quoting' || state === 'sending'} onClick={getQuote}>
          {state === 'quoting' ? 'Getting quote...' : 'Get quote'}</button>
        {!account && <p className="muted">Quotes work without a wallet. Sending needs one. <button type="button" className="btn btnGhost btnSm" onClick={onConnect}>Connect wallet</button></p>}
        {msg && <p className="err" role="alert">{msg}</p>}
      </div>

      <div className="panel relayPanel" aria-live="polite">
        <h3 className="docH3">Quote</h3>
        {!quote && state !== 'quoting' && <p className="muted">No quote yet. Set the route and amount, then get a quote. Quotes expire after 60 seconds.</p>}
        {state === 'quoting' && <p className="muted">Asking Relay for a route...</p>}
        {quote && <>
          <div className="relayRow"><span>You send</span><b>{quote.details?.currencyIn?.amountFormatted} ETH on {fromChain.name}</b></div>
          <div className="relayRow"><span>You receive (estimate)</span><b>{quote.details?.currencyOut?.amountFormatted} ETH on {toChain.name}</b></div>
          <div className="relayRow"><span>Minimum receive</span><b>{fromWei(quote.details?.currencyOut?.minimumAmount)} ETH</b></div>
          {quote.details?.timeEstimate ? <div className="relayRow"><span>Estimated time</span><b>{quote.details.timeEstimate} seconds</b></div> : null}
          <h3 className="docH3">Fees</h3>
          {feeRow('Platform fee 0.25%', f.app)}
          {feeRow('Relay relayer fee', f.relayer)}
          {feeRow('Network gas (estimate)', f.gas)}
          <p className="muted">Route: Relay solver deposit on {fromChain.name}, fill on {toChain.name}. Review the amounts before signing. The transaction goes from your wallet to the Relay deposit contract in the quote.</p>
          <button className="btn btnAccent btnLg" disabled={!account || state === 'sending' || state === 'tracking'}
            onClick={execute}>
            {!account ? 'Connect wallet to send' : state === 'sending' ? 'Waiting for wallet...' : 'Review done, send ' + amount + ' ETH'}</button>
          {!account && <p className="muted">Sending is disabled until a wallet is connected on {fromChain.name}.</p>}
        </>}
        {txHash && <p className="muted">Transaction: <span className="mono">{short(txHash)}</span>{status ? ' - Relay status: ' + status : ''}{state === 'done' ? ' - filled on ' + toChain.name + '.' : ''}</p>}
      </div>
    </div>
    <p className="fineprint">Testnet ETH has no value. Relay app fees accrue offchain in USDC on mainnet; on testnet this proves the fee is in the quote. Mainnet swap and bridge are not enabled on this site yet. Nothing here promises a token or money.</p>
  </section>
}
