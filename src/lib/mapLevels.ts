import type { RegionLevel } from "@/lib/regions";

/** 카카오맵 레벨 → 표시 단위 (PRD 3.2). 1~4 개별 건물, 5~7 동, 8~10 구, 11 이상 시. */
export const MARKER_MAX_LEVEL = 4;

export function regionLevelFor(mapLevel: number): RegionLevel | null {
  if (mapLevel <= MARKER_MAX_LEVEL) return null;
  if (mapLevel <= 7) return "dong";
  if (mapLevel <= 10) return "sigungu";
  return "sido";
}

/** Clicking a bubble zooms to the next finer unit. */
export const ZOOM_INTO: Record<RegionLevel, number> = { dong: 4, sigungu: 6, sido: 9 };

export const REGION_LABEL: Record<RegionLevel, string> = { dong: "동", sigungu: "구", sido: "시" };

/** Price tier relative to the average of the bubbles on screen (±10%). */
export type Tier = "low" | "mid" | "high";
export function tierOf(value: number, mean: number): Tier {
  if (value < mean * 0.9) return "low";
  if (value > mean * 1.1) return "high";
  return "mid";
}
