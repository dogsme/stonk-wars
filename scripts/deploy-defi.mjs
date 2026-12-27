// Deploy StonkDeFi to Base Sepolia and seed demo activity.
// Usage: BASE_SEPOLIA_RPC=https://base-sepolia-rpc.publicnode.com node scripts/deploy-defi.mjs
// Key: STONK_OWNER_KEY_FILE (default ~/workspace/keys/stonk-wars-demo2.key), never printed.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'

const ORDER = ['AAPLc','AMZNc','ANTc','CRCLc','GOOGLc','INTCc','METAc','MSFTc','MSTRc','NVDAc','SNDKc','SPCXc','TSLAc']
const rpc = process.env.BASE_SEPOLIA_RPC || 'https://base-sepolia-rpc.publicnode.com'
const cast = process.env.CAST_BIN || homedir() + '/tools/foundry/cast'
const key = readFileSync(process.env.STONK_OWNER_KEY_FILE || homedir() + '/workspace/keys/stonk-wars-demo2.key', 'utf8').trim()
const EXECUTOR = process.env.GRANT_EXECUTOR || '0xd82053F880a6495C554D6565Cfe50c7a325Ac897'
const snap = JSON.parse(readFileSync(new URL('../app/public/snapshot.json', import.meta.url), 'utf8'))
const prices = ORDER.map(sym => {
  const t = snap.tokens.find(x => x.symbol === sym)
  return (BigInt(Math.round(t.nav_price * 1e6)) * 10n ** 12n).toString()
})
const artifact = JSON.parse(readFileSync(new URL('../contracts/out/StonkDeFi.sol/StonkDeFi.json', import.meta.url), 'utf8'))
const bytecode = artifact.bytecode.object
const args = execFileSync(cast, ['abi-encode', 'constructor(string[13],uint256[13])',
  '[' + ORDER.map(s => '"' + s + '"').join(',') + ']', '[' + prices.join(',') + ']'], { encoding: 'utf8' }).trim()
function send(to, sig, ...a) {
  const out = execFileSync(cast, ['send', '--rpc-url', rpc, '--private-key', key, '--json',
    ...(to ? [to] : []), ...(sig ? [sig] : []), ...a], { encoding: 'utf8' })
  return JSON.parse(out)
}
const dep = send(null, null, '--create', bytecode + args.slice(2))
const addr = dep.contractAddress
console.log('deployed', addr, 'tx', dep.transactionHash, 'status', dep.status)
const owner = execFileSync(cast, ['call', addr, 'owner()(address)', '--rpc-url', rpc], { encoding: 'utf8' }).trim()
console.log('owner', owner)
console.log('setGrantRoles', send(addr, 'setGrantRoles(address,address)', owner, EXECUTOR).transactionHash)
const E = n => (BigInt(n) * 10n ** 18n).toString()
const deadline = String(Math.floor(Date.now() / 1000) + 3600)
console.log('faucet', send(addr, 'claimFaucet()').transactionHash)
console.log('checkIn', send(addr, 'checkIn()').transactionHash)
console.log('swap NVDAc', send(addr, 'swapBuy(uint8,uint256,uint256,uint256)', '9', E(1000), '0', deadline).transactionHash)
console.log('addLP NVDAc', send(addr, 'addLiquidity(uint8,uint256)', '9', E(2000)).transactionHash)
console.log('vault', send(addr, 'vaultDeposit(uint256)', E(2000)).transactionHash)
console.log('ADDRESS=' + addr)
