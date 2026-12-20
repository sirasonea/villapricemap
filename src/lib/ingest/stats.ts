/** Monthly price statistics for one region. Prices are 만원/평. */
export interface PriceStats {
  count: number; // 거래 건수 (해제 제외)
  avgPricePerPyeong: number | null; // 이상치(±3σ) 제외 평균
  medianPricePerPyeong: number | null;
  // For aggregating into larger regions / periods:
  trimmedSum: number;
  trimmedCount: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function computeStats(values: number[]): PriceStats {
  const n = values.length;
  if (n === 0) {
    return { count: 0, avgPricePerPyeong: null, medianPricePerPyeong: null, trimmedSum: 0, trimmedCount: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;

  let kept = values;
  if (n >= 10) {
    const mean = values.reduce((s, v) => s + v, 0) / n;
    const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / n);
    kept = values.filter((v) => Math.abs(v - mean) <= 3 * sd);
  }
  const trimmedSum = kept.reduce((s, v) => s + v, 0);
  return {
    count: n,
    avgPricePerPyeong: round1(trimmedSum / kept.length),
    medianPricePerPyeong: round1(median),
    trimmedSum: round1(trimmedSum),
    trimmedCount: kept.length,
  };
}
