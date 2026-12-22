/**
 * 미국 상장 종목 찾기 (Vercel /api/stocks?q=AAPL)
 *  · 출처: 미국 증권거래위원회(SEC) company_tickers_exchange.json. SEC는 정확성과 범위를 보장하지 않는다고 밝힙니다.
 *  · 하루 한 번만 받아 두고 재사용합니다. (SEC 요청 제한: 초당 10회)
 *  · 한국 종목 목록은 상업적 이용 조건이 확인된 출처가 아직 없어 연결하지 않았습니다.
 */

interface Row { ticker: string; name: string; exchange: string }
let cache: { at: number; rows: Row[] } | null = null;

async function load(): Promise<Row[]> {
  if (cache && Date.now() - cache.at < 86_400_000) return cache.rows;
  const res = await fetch('https://www.sec.gov/files/company_tickers_exchange.json', {
    headers: { 'User-Agent': 'Youngcha yeogreenji@users.noreply.github.com', Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate' },
  });
  if (!res.ok) throw new Error(`SEC ${res.status}`);
  const json = (await res.json()) as { fields: string[]; data: (string | number | null)[][] };
  const [n, t, e] = ['name', 'ticker', 'exchange'].map((k) => json.fields.indexOf(k));
  const rows = json.data
    .filter((r) => r[t] && r[e])
    .map((r) => ({ ticker: String(r[t]).toUpperCase(), name: String(r[n]), exchange: String(r[e]) }));
  cache = { at: Date.now(), rows };
  return rows;
}

export function search(rows: Row[], raw: string): Row[] {
  const q = raw.trim().toUpperCase().replace('.', '-');
  if (!q) return [];
  const rank = (r: Row) => {
    const name = r.name.toUpperCase();
    if (r.ticker === q) return 0;
    if (q.length >= 3 && name.startsWith(q)) return 1;
    if (r.ticker.startsWith(q)) return 2;
    if (q.length >= 3 && name.includes(` ${q}`)) return 3;
    return 9;
  };
  return rows
    .map((r) => ({ r, k: rank(r) }))
    .filter((x) => x.k < 9)
    .sort((a, b) => a.k - b.k || a.r.ticker.length - b.r.ticker.length)
    .slice(0, 5)
    .map((x) => x.r);
}

export async function GET(request: Request): Promise<Response> {
  const q = (new URL(request.url).searchParams.get('q') ?? '').slice(0, 40);
  try {
    const items = search(await load(), q);
    return Response.json({ ok: true, items }, { headers: { 'cache-control': 'public, s-maxage=86400, stale-while-revalidate=604800' } });
  } catch (error) {
    console.error('stocks', error instanceof Error ? error.message : error);
    return Response.json({ ok: false, items: [] }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
