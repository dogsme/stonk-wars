// STONK WARS league engine — deterministic paper-portfolio engine.
//
// Agents hold real share counts bought at real Chainlink NAV. Every NAV
// refresh re-prices the portfolios, appends a value-history point, and runs
// each strategy's rebalancing rule. Decisions and trades are generated from
// actual NAV deltas and persisted in app/public/league.json, so standings
// genuinely evolve over time. No invented prices, no simulated path.

export const START_CASH = 10000
export const SEASON_SETTLES_AT = '2026-12-31T23:59:59Z'
export const AGENT_DEFS = [
  { id: 0, name: 'Momentum Maniac', strat: 'momentum' },
  { id: 1, name: 'Dividend Diva', strat: 'dividend' },
  { id: 2, name: 'Value Vampire', strat: 'value' },
  { id: 3, name: 'Meme Goblin', strat: 'meme' },
  { id: 4, name: 'Index Monk', strat: 'index' },
]
const DRIFT_THRESHOLD = 0.06 // 6pp allocation drift triggers a rebalance
const MAX_HISTORY = 1500
const MAX_DECISIONS = 80
const MAX_TRADES = 120

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967295 }
const pct = (x, d = 2) => `${x >= 0 ? '+' : ''}${x.toFixed(d)}%`
const usd = n => '$' + n.toLocaleString('en-US', { maximumFractionDigits: 0 })

export function score(t, strat, navChange = {}) {
  const mcap = t.total_supply * t.nav_price
  // Multiplier drift above 1 = reinvested distributions. Cap the signal so a
  // split (e.g. multiplier 8) does not masquerade as dividend yield.
  const multDev = (t.multiplier > 1 && t.multiplier <= 1.05) ? (t.multiplier - 1) * 10000 : 0
  const chg = navChange[t.symbol] || 0
  const tie = hash(t.symbol + strat) * 0.05
  switch (strat) {
    case 'momentum': return Math.log10(mcap + 1) * 2 + t.nav_price / 100 + chg * 2 + tie
    case 'dividend': return multDev * 3 + Math.log10(mcap + 1) + tie
    case 'value': return Math.log10(mcap + 1) * 2 - t.nav_price / 80 + tie
    case 'meme': return -Math.log10(t.total_supply + 1) * 2 + (t.symbol.length <= 5 ? 1 : 0) + tie * 3
    default: return Math.log10(mcap + 1) + tie * 0.2
  }
}

// Target weights (fractions summing to 1) for a strategy at current NAV.
export function targetWeights(tokens, strat, navChange = {}) {
  const n = strat === 'index' ? Math.min(12, tokens.length) : 5
  const picks = [...tokens].sort((a, b) => score(b, strat, navChange) - score(a, strat, navChange)).slice(0, n)
  const raw = strat === 'index'
    ? picks.map(p => p.total_supply * p.nav_price)
    : picks.map((_, i) => n - i)
  const tot = raw.reduce((a, b) => a + b, 0)
  const out = {}
  picks.forEach((p, i) => { out[p.symbol] = raw[i] / tot })
  return out
}

const navMap = tokens => Object.fromEntries(tokens.map(t => [t.symbol, t.nav_price]))
const multMap = tokens => Object.fromEntries(tokens.map(t => [t.symbol, t.multiplier]))

export function portfolioValue(agent, nav) {
  let v = agent.cash || 0
  for (const [sym, shares] of Object.entries(agent.holdings)) {
    if (nav[sym]) v += shares * nav[sym]
  }
  return v
}

function buyTargets(agent, tokens, t, reason) {
  const nav = navMap(tokens)
  const value = portfolioValue(agent, nav)
  const targets = targetWeights(tokens, agent.strat, agent._navChange || {})
  const trades = []
  const symbols = new Set([...Object.keys(agent.holdings), ...Object.keys(targets)])
  for (const sym of symbols) {
    const targetShares = targets[sym] ? (value * targets[sym]) / nav[sym] : 0
    const delta = targetShares - (agent.holdings[sym] || 0)
    if (Math.abs(delta * nav[sym]) >= 1) {
      trades.push({
        t, side: delta > 0 ? 'BUY' : 'SELL', symbol: sym,
        shares: +Math.abs(delta).toFixed(4), nav: nav[sym],
        value: +Math.abs(delta * nav[sym]).toFixed(2),
      })
    }
    if (targetShares > 0) agent.holdings[sym] = +targetShares.toFixed(6)
    else delete agent.holdings[sym]
  }
  agent.cash = 0
  agent.trades = [...trades.reverse(), ...agent.trades].slice(0, MAX_TRADES)
  return trades
}

function decide(agent, t, kind, text) {
  agent.decisions = [{ t, kind, text }, ...agent.decisions].slice(0, MAX_DECISIONS)
}

export function initLeague(tokens, t) {
  const league = {
    season: 1, started_at: t, settles_at: SEASON_SETTLES_AT, updated_at: t,
    start_cash: START_CASH,
    agents: AGENT_DEFS.map(d => ({ ...d, cash: START_CASH, holdings: {}, decisions: [], trades: [] })),
    history: [], last_nav: {}, last_multiplier: {},
  }
  for (const agent of league.agents) {
    const trades = buyTargets(agent, tokens, t)
    const top = trades.filter(x => x.side === 'BUY').sort((a, b) => b.value - a.value)[0]
    decide(agent, t, 'open',
      `Season 1 book opened: ${usd(START_CASH)} deployed across ${Object.keys(agent.holdings).length} names at Chainlink NAV. Largest position ${top.symbol} ${usd(top.value)} at $${top.nav.toFixed(2)}.`)
  }
  return stepLeague(league, tokens, t, { opening: true })
}

// Advance the league with a fresh NAV snapshot. Mutates and returns league.
export function stepLeague(league, tokens, t, opts = {}) {
  const nav = navMap(tokens)
  const mult = multMap(tokens)
  const prevNav = league.last_nav || {}
  const navChange = {}
  for (const sym of Object.keys(nav)) {
    if (prevNav[sym]) navChange[sym] = (nav[sym] / prevNav[sym] - 1) * 100
  }
  const values = league.agents.map(a => +portfolioValue(a, nav).toFixed(2))

  if (!opts.opening) {
    league.agents.forEach((agent, i) => {
      agent._navChange = navChange
      const value = values[i]
      const targets = targetWeights(tokens, agent.strat, navChange)
      const current = {}
      for (const [sym, shares] of Object.entries(agent.holdings)) {
        if (nav[sym]) current[sym] = (shares * nav[sym]) / value
      }
      const symbols = new Set([...Object.keys(current), ...Object.keys(targets)])
      let drift = 0
      for (const sym of symbols) drift = Math.max(drift, Math.abs((current[sym] || 0) - (targets[sym] || 0)))
      const entrants = Object.keys(targets).filter(s => !(s in current))
      const exits = Object.keys(current).filter(s => !(s in targets))
      // Biggest mover among current holdings, for the decision note.
      const mover = Object.keys(current)
        .filter(s => navChange[s] !== undefined)
        .sort((a, b) => Math.abs(navChange[b]) - Math.abs(navChange[a]))[0]
      const moverNote = mover && Math.abs(navChange[mover]) >= 0.05
        ? `${mover} ${pct(navChange[mover])} since last NAV refresh. ` : ''
      // Multiplier (distribution) events on holdings.
      const multEvents = Object.keys(current).filter(s =>
        league.last_multiplier?.[s] !== undefined && mult[s] !== league.last_multiplier[s])

      if (entrants.length || exits.length || drift > DRIFT_THRESHOLD) {
        const why = entrants.length || exits.length
          ? `Ranking changed: ${entrants.join(', ') || 'no entrant'} in, ${exits.join(', ') || 'nothing'} out.`
          : `Allocation drift ${(drift * 100).toFixed(1)}pp exceeded the ${(DRIFT_THRESHOLD * 100).toFixed(0)}pp rebalance threshold.`
        const trades = buyTargets(agent, tokens, t)
        decide(agent, t, 'rebalance',
          `${moverNote}${why} Rebalanced ${trades.length} legs at current NAV; book now ${usd(portfolioValue(agent, nav))} (${pct((value / START_CASH - 1) * 100)} season).`)
      } else if (multEvents.length) {
        const s = multEvents[0]
        decide(agent, t, 'distribution',
          `${s} multiplier moved ${league.last_multiplier[s].toFixed(6)} to ${mult[s].toFixed(6)}: distribution reinvested into the token. Book ${usd(value)} (${pct((value / START_CASH - 1) * 100)} season). Holding.`)
      } else if (mover && Math.abs(navChange[mover]) >= 0.05) {
        decide(agent, t, 'hold',
          `${moverNote}Book ${usd(value)} (${pct((value / START_CASH - 1) * 100)} season). Drift ${(drift * 100).toFixed(1)}pp is under the ${(DRIFT_THRESHOLD * 100).toFixed(0)}pp threshold, no rebalance.`)
      }
      delete agent._navChange
    })
  }

  const finalValues = league.agents.map(a => +portfolioValue(a, nav).toFixed(2))
  const last = league.history[league.history.length - 1]
  if (!last || last.t !== t) {
    league.history.push({ t, values: finalValues, nav })
    league.history = league.history.slice(-MAX_HISTORY)
  }
  league.last_nav = nav
  league.last_multiplier = mult
  league.updated_at = t
  return league
}
