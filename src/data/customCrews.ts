import type { Crew, Market, Tone } from '../types';
import { floorUnitFor } from '../lib/floorTier';

/** 이용자가 직접 개척한 행성. 1차 시안에서는 이 기기에만 저장됩니다. */
export interface CustomCrew extends Crew {
  custom: true;
  founder: string;
}

/** 종목번호 모양인지만 봅니다. 실제 상장 여부는 아직 확인하지 못합니다. */
export function parseCode(input: string): { code: string; market: Market } | null {
  const v = padCode(input.trim().toUpperCase());
  if (/^\d[0-9A-Z]{5}$/.test(v)) return { code: v, market: 'KR' };
  if (/^[A-Z]{1,5}(\.[A-Z])?$/.test(v)) return { code: v, market: 'US' };
  return null;
}

/** 앞자리 0을 빼고 친 한국 종목번호를 여섯 자리로 채웁니다. 5930 → 005930 */
export function padCode(v: string): string {
  return /^\d{4,5}$/.test(v) ? v.padStart(6, '0') : v;
}

export function seedOf(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function makeCrew(code: string, market: Market, name: string, price: number, founder: string): CustomCrew {
  const currency = market === 'KR' ? 'KRW' : 'USD';
  const tones: Tone[] = ['blue', 'amber', 'rose', 'violet', 'green'];
  const text = '아직 대화가 없어요. 첫 무전을 남겨 보세요.';
  return {
    custom: true,
    founder,
    id: `my-${code}`,
    ticker: code,
    name: { ko: name, en: name },
    market,
    sector: { ko: '직접 개척', en: 'Founded by you' },
    currency,
    refPrice: price,
    floorUnit: floorUnitFor(price, currency) ?? 1,
    character: 'rabbit',
    tone: tones[seedOf(code) % tones.length],
    membersSample: 1,
    onlineSample: 1,
    rooms: 1,
    lastMessage: { ko: text, en: 'No messages yet. Send the first one.' },
    lastActivityMinutes: 0,
    summary: { ko: text, en: 'No messages yet.' },
    aliases: [code, name],
    badgeSamples: [],
  };
}
