import type { Market } from '../types';

export type Session = 'regular' | 'after' | 'closed';

/**
 * 지금 장이 열렸는지. 시간표만 보며 공휴일·임시휴장은 반영하지 않습니다.
 *  · 한국: 정규장 09:00~15:30, 애프터마켓 16:00~20:00 (한국거래소, 2026-09-14 시행)
 *  · 미국: 정규장 09:30~16:00 (뉴욕 시각, 서머타임은 브라우저가 처리)
 */
export function sessionOf(market: Market, now = new Date()): Session {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: market === 'KR' ? 'Asia/Seoul' : 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  if (['Sat', 'Sun'].includes(get('weekday'))) return 'closed';
  const m = Number(get('hour')) * 60 + Number(get('minute'));
  if (market === 'KR') return m >= 540 && m < 930 ? 'regular' : m >= 960 && m < 1200 ? 'after' : 'closed';
  return m >= 570 && m < 960 ? 'regular' : 'closed';
}
