// Push NAV snapshot prices to the StonkDeFi arena contract (Base Sepolia).
// Usage: node scripts/update-prices.mjs [--dry-run]
// Env: DEFI_ADDRESS (required), STONK_OWNER_KEY_FILE (default
// ~/workspace/keys/stonk-wars-demo2.key), BASE_SEPOLIA_RPC (default
// https://sepolia.base.org), CAST_BIN (default ~/tools/foundry/cast).
// Schedule example (cron, every 15 min after fetch-snapshot):
//   */15 * * * * cd ~/workspace/stocks-maxxing && node scripts/fetch-snapshot.mjs && DEFI_ADDRESS=0x... node scripts/update-prices.mjs
// The contract enforces a 20% deviation cap per update and stamps
// pricesUpdatedAt; the UI warns after 36h and swaps revert after 7 days.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'

const ORDER = ['AAPLc','AMZNc','ANTc','CRCLc','GOOGLc','INTCc','METAc','MSFTc','MSTRc','NVDAc','SNDKc','SPCXc','TSLAc']
const addr = process.env.DEFI_ADDRESS
if (!addr) { console.error('DEFI_ADDRESS env required'); process.exit(1) }
const rpc = process.env.BASE_SEPOLIA_RPC || 'https://sepolia.base.org'
const cast = process.env.CAST_BIN || homedir() + '/tools/foundry/cast'
const snap = JSON.parse(readFileSync(new URL('../app/public/snapshot.json', import.meta.url), 'utf8'))
const prices = ORDER.map(sym => {
  const t = snap.tokens.find(x => x.symbol === sym)
  if (!t || !(t.nav_price > 0)) throw new Error('missing NAV for ' + sym)
  return BigInt(Math.round(t.nav_price * 1e6)) * 10n ** 12n // 18 decimals
})
console.log('snapshot fetched_at', snap.fetched_at)
ORDER.forEach((s, i) => console.log(s, Number(prices[i]) / 1e18))
if (process.argv.includes('--dry-run')) { console.log('dry run, nothing sent'); process.exit(0) }
const keyFile = process.env.STONK_OWNER_KEY_FILE || homedir() + '/workspace/keys/stonk-wars-demo2.key'
const key = readFileSync(keyFile, 'utf8').trim()
const arg = '[' + prices.map(p => p.toString()).join(',') + ']'
const out = execFileSync(cast, ['send', addr, 'setPrices(uint256[13])', arg,
  '--rpc-url', rpc, '--private-key', key], { encoding: 'utf8' })
console.log(out.split('\n').filter(l => /transactionHash|status|blockNumber/.test(l)).join('\n'))
