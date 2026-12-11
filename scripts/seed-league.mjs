// One-time seed: replay every historical NAV snapshot in git history through
// the league engine so Season 1 history is real from the first recorded NAV.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { initLeague, stepLeague } from './league-engine.mjs'

const root = new URL('..', import.meta.url).pathname
const commits = execFileSync('git', ['log', '--all', '--reverse', '--format=%h', '--', 'app/public/snapshot.json'], { cwd: root, encoding: 'utf8' })
  .trim().split('\n').filter(Boolean)
const snapshots = []
for (const c of commits) {
  try {
    const d = JSON.parse(execFileSync('git', ['show', `${c}:app/public/snapshot.json`], { cwd: root, encoding: 'utf8' }))
    if (d.fetched_at && d.tokens?.length) snapshots.push(d)
  } catch {}
}
const current = JSON.parse(readFileSync(root + 'app/public/snapshot.json', 'utf8'))
if (!snapshots.some(s => s.fetched_at === current.fetched_at)) snapshots.push(current)
snapshots.sort((a, b) => a.fetched_at.localeCompare(b.fetched_at))

let league = null
for (const snap of snapshots) {
  const tokens = snap.tokens.filter(t => t.nav_price)
  const t = new Date(snap.fetched_at).toISOString()
  league = league ? stepLeague(league, tokens, t) : initLeague(tokens, t)
  console.log(t, league.agents.map((a, i) => `${a.name.split(' ')[0]} $${league.history[league.history.length - 1].values[i]}`).join(' · '))
}
writeFileSync(root + 'app/public/league.json', JSON.stringify(league))
console.log(`league.json written: ${league.history.length} history points, started ${league.started_at}`)
