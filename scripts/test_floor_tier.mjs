// 층 단위 구간표 검사: node scripts/test_floor_tier.mjs  (esbuild로 번들 후 실행)
import { execSync } from 'node:child_process'
execSync('npx esbuild src/lib/floorTier.ts src/data/crews.ts --bundle --format=esm --platform=node --outdir=.tmp/t --out-extension:.js=.mjs', { stdio: 'ignore' })
const { floorUnitFor, tierFor } = await import('../.tmp/t/lib/floorTier.mjs')
const { crews } = await import('../.tmp/t/data/crews.mjs')
let fail = 0
const bad = (m) => { console.log('FAIL', m); fail++ }
const cases = [[0.5,'KRW',null],[999,'KRW',10],[1000,'KRW',100],[4999,'KRW',100],[5000,'KRW',500],[19999,'KRW',500],[20000,'KRW',2000],[99999,'KRW',2000],[100000,'KRW',10000],[499999,'KRW',10000],[500000,'KRW',50000],[2000000,'KRW',50000],
  [0.5,'USD',0.05],[1,'USD',0.25],[5,'USD',1],[25,'USD',5],[100,'USD',20],[500,'USD',100]]
for (const [p, c, u] of cases) { const got = floorUnitFor(p, c); if (p === 0.5 && c === 'KRW' ? got !== 10 : got !== u) bad(`${p} ${c} → ${got} (기대 ${u})`) }
if (floorUnitFor(0, 'KRW') !== null || floorUnitFor(null, 'USD') !== null || floorUnitFor(NaN, 'KRW') !== null) bad('기준가 없음이 null이 아님')
for (const c of crews) {
  const want = floorUnitFor(c.refPrice, c.currency)
  if (c.floorUnit !== want) bad(`${c.id}: floorUnit ${c.floorUnit} ≠ 구간표 ${want}`)
  const floors = c.refPrice / c.floorUnit
  if (floors < 5 || floors > 100) bad(`${c.id}: 기준가가 ${floors.toFixed(1)}층 — 구간이 어긋남`)
}
console.log(fail ? `FAIL ${fail}` : `PASS: 층 단위 구간표 + 샘플 종목 ${crews.length}개 일치`)
process.exit(fail ? 1 : 0)
