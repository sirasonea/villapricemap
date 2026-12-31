/*
 * 재개발·재건축 구역 (지도 레이어). Pure module, used by the import script, the API and the client.
 * Sources: 정비사업 정보몽땅 (서울 진행 단계), 서울 열린데이터광장 OA-20957 (서울 경계),
 * 인천시 정비사업 추진현황, 경기데이터드림 일반 정비사업 추진현황. See SETUP.md 8-7.
 */

export type RedevRegion = "seoul" | "incheon" | "gyeonggi";

export const REDEV_CATEGORIES = ["redevelop", "rebuild", "small"] as const;
export type RedevCategory = (typeof REDEV_CATEGORIES)[number];
export const REDEV_CATEGORY_LABEL: Record<RedevCategory, string> = {
  redevelop: "재개발",
  rebuild: "재건축",
  small: "소규모",
};

/** In order. Projects past 준공 (이전고시, 해산) are not stored. */
export const REDEV_STAGES = ["plan", "zone", "committee", "union", "permit", "dispose", "move", "build", "done"] as const;
export type RedevStage = (typeof REDEV_STAGES)[number];

export const REDEV_STAGE_LABEL: Record<RedevStage, string> = {
  plan: "계획 준비",
  zone: "정비구역 지정",
  committee: "추진위원회 승인",
  union: "조합설립 인가",
  permit: "사업시행 인가",
  dispose: "관리처분 인가",
  move: "이주·철거",
  build: "착공",
  done: "준공",
};

/** Map colors by phase, not by single stage, so the legend stays readable. */
export const REDEV_PHASES = [
  { label: "초기 (조합 전)", color: "#d97706", stages: ["plan", "zone", "committee"] },
  { label: "조합·사업시행", color: "#16a34a", stages: ["union", "permit"] },
  { label: "관리처분·이주", color: "#2563eb", stages: ["dispose", "move"] },
  { label: "착공·준공", color: "#c026d3", stages: ["build", "done"] },
] as const satisfies readonly { label: string; color: string; stages: readonly RedevStage[] }[];
export const redevColor = (s: RedevStage) => REDEV_PHASES.find((p) => (p.stages as readonly RedevStage[]).includes(s))!.color;

export interface RedevZone {
  id: string;
  region: RedevRegion;
  category: RedevCategory;
  name: string;
  /** 자치구 / 시·군·구 */
  gu: string;
  address: string;
  /** Type as the source writes it, e.g. "재개발(주택정비형)". */
  type: string;
  stage: RedevStage;
  /** Stage as the source writes it. */
  stageRaw: string;
  lat: number;
  lng: number;
  /** Encoded polygon rings (Google polyline format, first ring outer). Absent = only a point is known. */
  rings?: string[];
  /** First date each stage was reached, YYYY-MM-DD. */
  dates: Partial<Record<RedevStage, string>>;
  /** ㎡ */
  area?: number;
  unitsBefore?: number;
  unitsAfter?: number;
  unitsSale?: number;
  unitsRent?: number;
  members?: number;
  far?: number;
  floors?: string;
  url?: string;
  /** Later news than the source's reference date; the estimate is hidden when set. */
  note?: string;
}

/** One transition between stages with the completed durations (years, ascending) seen in the Seoul data. */
export interface RedevStep {
  from: RedevStage;
  to: RedevStage;
  years: number[];
}

export type RedevTrack = "zone" | "small";
export type RedevStats = Record<RedevTrack, RedevStep[]>;

export interface RedevData {
  /** Date the Seoul progress was collected. */
  collectedAt: string | null;
  stats: RedevStats;
  zones: RedevZone[];
}

export const trackOf = (c: RedevCategory): RedevTrack => (c === "small" ? "small" : "zone");

/** Path from each stage to 준공. 이주 is part of 관리처분 → 착공, 추진위 and 구역 지정 both lead to 조합설립. */
export const REDEV_NEXT: Record<RedevTrack, Partial<Record<RedevStage, RedevStage>>> = {
  zone: { zone: "union", committee: "union", union: "permit", permit: "dispose", dispose: "build", build: "done" },
  small: { zone: "union", committee: "union", union: "permit", permit: "build", build: "done" },
};

/** Fewest completed cases a step needs before it is used. */
export const MIN_CASES = 5;

const DAY = 86_400_000;
export const yearsBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY / 365.25;

export function quantile(sorted: number[], q: number): number {
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo);
}

export interface RedevEstimate {
  /** Years to 준공: middle, and the 25% / 75% sums. */
  mid: number;
  low: number;
  high: number;
  /** Counted from 구역 지정 because the zone has none yet. */
  fromZone: boolean;
  /** Stayed at this stage longer than nearly every completed case. */
  delayed: boolean;
  /** Years at the current stage, when its date is known. */
  elapsed: number | null;
  /** Fewest cases behind any step. */
  cases: number;
  steps: { from: RedevStage; to: RedevStage; mid: number }[];
}

/**
 * Rough remaining time: for the current step, the median of what was left for cases that also lasted
 * longer than the time already spent; then the medians of the following steps.
 */
export function estimateRedev(zone: Pick<RedevZone, "category" | "stage" | "dates" | "note">, stats: RedevStats, today: string): RedevEstimate | null {
  if (zone.stage === "done" || zone.note) return null;
  const track = trackOf(zone.category);
  const next = REDEV_NEXT[track];
  const stepOf = (from: RedevStage) => stats[track].find((s) => s.from === from && s.to === next[from]);

  const fromZone = zone.stage === "plan";
  let at: RedevStage = fromZone ? "zone" : zone.stage;
  if (at === "move" || (track === "small" && at === "dispose")) at = track === "small" ? "permit" : "dispose";

  const since = fromZone ? undefined : zone.dates[at];
  const elapsed = since ? Math.max(0, yearsBetween(since, today)) : null;
  const out: RedevEstimate = { mid: 0, low: 0, high: 0, fromZone, delayed: false, elapsed, cases: Infinity, steps: [] };

  for (let first = true; at !== "done"; first = false) {
    const step = stepOf(at);
    if (!step || step.years.length < MIN_CASES) return null;
    let years = step.years;
    if (first && elapsed) {
      const longer = years.filter((y) => y > elapsed).map((y) => y - elapsed);
      if (longer.length >= MIN_CASES) years = longer;
      else out.delayed = true; // no comparable case: treat the step as if it started today
    }
    const mid = quantile(years, 0.5);
    out.mid += mid;
    out.low += quantile(years, 0.25);
    out.high += quantile(years, 0.75);
    out.cases = Math.min(out.cases, step.years.length);
    out.steps.push({ from: at, to: step.to, mid });
    at = step.to;
  }
  return out;
}

/** Google encoded polyline, 5 decimals. Firestore cannot hold nested arrays, and this is ~4x smaller than JSON. */
export function encodeRing(points: [number, number][]): string {
  let out = "";
  let pLat = 0;
  let pLng = 0;
  const put = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 0x20) {
      out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    out += String.fromCharCode(n + 63);
  };
  for (const [lat, lng] of points) {
    const a = Math.round(lat * 1e5);
    const b = Math.round(lng * 1e5);
    put(a - pLat);
    put(b - pLng);
    pLat = a;
    pLng = b;
  }
  return out;
}

export function decodeRing(s: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const get = () => {
    let shift = 0;
    let n = 0;
    let b: number;
    do {
      b = s.charCodeAt(i++) - 63;
      n |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return n & 1 ? ~(n >> 1) : n >> 1;
  };
  while (i < s.length) {
    lat += get();
    lng += get();
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

/** Ray casting; points and ring are [x, y]. */
export function inRing(x: number, y: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
