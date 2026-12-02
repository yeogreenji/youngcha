/**
 * 층 단위 가격대 구간표 — 종목의 기준가로 ‘1층에 해당하는 가격’을 정합니다.
 *
 * 왜 구간제인가
 *  · 한 가지 단위(예: 1,000원)로 모두를 재면 동전주는 몇 층 안 되고, 수십만 원대 종목은 수백 층이 됩니다.
 *  · 구간마다 단위를 달리하면 대부분 종목이 10~50층 안팎에 들어와 ‘21층 대원’ 같은 말맛이 유지됩니다.
 *
 * 규칙
 *  1) 단위는 종목의 ‘기준가’로 한 번 정하고 고정합니다. 주가가 움직여 구간을 넘나들어도 층 계산이 매일 바뀌지 않습니다.
 *  2) 기준가는 분기마다 다시 볼 수 있고, 단위가 바뀌면 개인이 입력한 평단가는 그대로 두고 층만 새 단위로 다시 계산합니다.
 *  3) 아래 구간·단위는 제안값이며 사용자 승인 전 확정이 아닙니다(PROJECT_SPEC 승인 항목 A-3).
 */
import type { Currency, Localized } from '../types';

export interface PriceTier {
  id: string;
  /** 이 값 미만이면 이 구간. 마지막 구간은 Infinity */
  below: number;
  /** 1층에 해당하는 가격 */
  unit: number;
  label: Localized;
}

export const KRW_TIERS: PriceTier[] = [
  { id: 'krw-penny', below: 1_000, unit: 10, label: { ko: '동전주 1천원 미만', en: 'Penny — under ₩1,000' } },
  { id: 'krw-low', below: 5_000, unit: 100, label: { ko: '1천~5천원', en: '₩1,000–5,000' } },
  { id: 'krw-small', below: 20_000, unit: 500, label: { ko: '5천~2만원', en: '₩5,000–20,000' } },
  { id: 'krw-mid', below: 100_000, unit: 2_000, label: { ko: '2만~10만원', en: '₩20,000–100,000' } },
  { id: 'krw-high', below: 500_000, unit: 10_000, label: { ko: '10만~50만원', en: '₩100,000–500,000' } },
  { id: 'krw-top', below: Infinity, unit: 50_000, label: { ko: '50만원 이상', en: '₩500,000+' } },
];

export const USD_TIERS: PriceTier[] = [
  { id: 'usd-penny', below: 1, unit: 0.05, label: { ko: '동전주 1달러 미만', en: 'Penny — under $1' } },
  { id: 'usd-low', below: 5, unit: 0.25, label: { ko: '1~5달러', en: '$1–5' } },
  { id: 'usd-small', below: 25, unit: 1, label: { ko: '5~25달러', en: '$5–25' } },
  { id: 'usd-mid', below: 100, unit: 5, label: { ko: '25~100달러', en: '$25–100' } },
  { id: 'usd-high', below: 500, unit: 20, label: { ko: '100~500달러', en: '$100–500' } },
  { id: 'usd-top', below: Infinity, unit: 100, label: { ko: '500달러 이상', en: '$500+' } },
];

export function tiersOf(currency: Currency): PriceTier[] {
  return currency === 'KRW' ? KRW_TIERS : USD_TIERS;
}

/** 기준가에 맞는 구간. 기준가가 없거나 0 이하면 null(= 단위를 정할 수 없음) */
export function tierFor(refPrice: number | null | undefined, currency: Currency): PriceTier | null {
  if (refPrice === null || refPrice === undefined || !Number.isFinite(refPrice) || refPrice <= 0) return null;
  return tiersOf(currency).find((tier) => refPrice < tier.below) ?? null;
}

/** 기준가 → 1층 단위. 정할 수 없으면 null */
export function floorUnitFor(refPrice: number | null | undefined, currency: Currency): number | null {
  return tierFor(refPrice, currency)?.unit ?? null;
}
