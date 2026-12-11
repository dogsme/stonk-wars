// Fetch fresh NAV snapshot from the Coinbase Tokenized Stocks API.
// Robust by design: on any failure the existing snapshot is left untouched
// and the script exits 0, so a flaky API can never break the live site.
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'

const OUT = new URL('../app/public/snapshot.json', import.meta.url).pathname
const LEAGUE_OUT = new URL('../app/public/league.json', import.meta.url).pathname
const API = 'https://api.coinbase.com/v1/tokenized-stocks?page_size=500&include_zero_supply=false'
const FORCE = process.env.FORCE_SNAPSHOT === '1'

async function fetchTokens() {
  let lastErr
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(API, { signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const data = await r.json()
      const slim = (data.tokens || []).filter(t => t.nav_price).map(t => ({
        symbol: t.symbol, name: t.name, contract_address: t.contract_address,
        icon_url: t.icon_url, total_supply: t.total_supply, multiplier: t.multiplier,
        nav_price: t.nav_price, nav_price_updated_at: t.nav_price_updated_at,
      })).sort((a, b) => a.symbol.localeCompare(b.symbol))
      if (slim.length < 5) throw new Error(`only ${slim.length} NAV names, refusing to overwrite`)
      let actions = []
      try {
        const ar = await fetch('https://api.coinbase.com/v1/tokenized-stocks/corporate-actions?page_size=8', { signal: AbortSignal.timeout(15000) })
        if (ar.ok) actions = ((await ar.json()).corporate_actions || []).map(a => ({
          symbol: a.symbol, description: a.description, status: a.status,
          announced_at: a.announced_at, applied_at: a.applied_at, uri: a.uri,
        }))
      } catch {}
      return { tokens: slim, corporate_actions: actions }
    } catch (e) {
      lastErr = e
      console.warn(`attempt ${attempt} failed: ${e.message}`)
      if (attempt < 3) await new Promise(res => setTimeout(res, attempt * 3000))
    }
  }
  throw lastErr
}

try {
  const { tokens, corporate_actions } = await fetchTokens()
  let prev = null
  if (existsSync(OUT)) { try { prev = JSON.parse(readFileSync(OUT, 'utf8')) } catch {} }
  const prevTokens = prev?.tokens ? [...prev.tokens].sort((a, b) => a.symbol.localeCompare(b.symbol)) : null
  const changed = FORCE || JSON.stringify(prevTokens) !== JSON.stringify(tokens)
    || JSON.stringify(prev?.corporate_actions || []) !== JSON.stringify(corporate_actions)
  if (!changed) {
    console.log(`snapshot unchanged (${tokens.length} names, fetched_at ${prev.fetched_at}), keeping existing file`)
    process.exit(0)
  }
  const snapshot = { tokens, corporate_actions, fetched_at: new Date().toISOString() }
  writeFileSync(OUT + '.tmp', JSON.stringify(snapshot))
  renameSync(OUT + '.tmp', OUT)
  console.log(`snapshot updated: ${tokens.length} names, fetched_at ${snapshot.fetched_at}`)
  // Advance the league engine with the fresh NAV: re-price portfolios,
  // append value history, run rebalancing rules, persist decisions/trades.
  try {
    const { initLeague, stepLeague } = await import('./league-engine.mjs')
    let league = null
    if (existsSync(LEAGUE_OUT)) { try { league = JSON.parse(readFileSync(LEAGUE_OUT, 'utf8')) } catch {} }
    league = league ? stepLeague(league, tokens, snapshot.fetched_at) : initLeague(tokens, snapshot.fetched_at)
    writeFileSync(LEAGUE_OUT + '.tmp', JSON.stringify(league))
    renameSync(LEAGUE_OUT + '.tmp', LEAGUE_OUT)
    const last = league.history[league.history.length - 1]
    console.log(`league advanced: ${league.history.length} history points, values ${last.values.join(', ')}`)
  } catch (e) { console.warn(`league step failed (${e.message}); snapshot still updated`) }
} catch (e) {
  console.warn(`API fetch failed (${e.message}); keeping existing snapshot, site unaffected`)
  process.exit(0)
}
