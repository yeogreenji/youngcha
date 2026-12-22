// 미국 종목 찾기 순서 검사: node scripts/test_stocks.mjs
import { execSync } from 'node:child_process'
execSync('npx esbuild api/stocks.ts --bundle --format=esm --platform=node --outfile=.tmp/t/stocks.mjs', { stdio: 'ignore' })
const { search } = await import('../.tmp/t/stocks.mjs')
const rows = [['T','AT&T INC.'],['TSLA','Tesla, Inc.'],['BRK-B','BERKSHIRE HATHAWAY INC'],['AAPL','Apple Inc.'],['APLE','Apple Hospitality REIT, Inc.']].map(([ticker,name])=>({ticker,name,exchange:'NYSE'}))
const is=(q,w)=>{const g=search(rows,q)[0]?.ticker; if(g!==w){console.log('FAIL',q,g,w);process.exit(1)}}
is('T','T'); is('tesla','TSLA'); is('brk.b','BRK-B'); is('apple','AAPL'); is('zzzz',undefined); is('',undefined)
console.log('PASS: 미국 종목 찾기')
