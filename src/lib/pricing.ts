/** 1평 = 3.3058㎡ */
export const SQM_PER_PYEONG = 3.3058;

/** 평당가(만원) = 거래금액(만원) ÷ (전용면적㎡ ÷ 3.3058). 소수 첫째 자리 반올림. */
export function pricePerPyeong(priceManwon: number, areaSqm: number): number {
  return Math.round((priceManwon / (areaSqm / SQM_PER_PYEONG)) * 10) / 10;
}
