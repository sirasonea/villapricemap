import { SQM_PER_PYEONG } from "@/lib/pricing";

const trimZeros = (s: string) => s.replace(/\.?0+$/, "");

/** 만원 → "2.35억", "9,800만". */
export function formatPrice(manwon: number): string {
  if (manwon >= 10000) return `${trimZeros((manwon / 10000).toFixed(2))}억`;
  return `${manwon.toLocaleString("ko-KR")}만`;
}

/** 만원/평 → "1,850만" (단위 "/평"은 호출하는 쪽에서 붙임). */
export const formatPpp = (manwon: number) => `${Math.round(manwon).toLocaleString("ko-KR")}만`;

/** ㎡ → 평 (소수 첫째 자리). */
export const toPyeong = (sqm: number) => trimZeros((sqm / SQM_PER_PYEONG).toFixed(1));

/** "2026-11-28" → "2026.11.28" */
export const formatDate = (iso: string) => iso.replace(/-/g, ".");
