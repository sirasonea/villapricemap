/*
 * 신축부지 개략 설계: 대지면적·용도지역·도로폭으로 빌라(다세대/연립) 몇 세대가 들어가는지 추정.
 * Pure (no server-only imports). A rough feasibility estimate, not a building design:
 *  - 1층 필로티 주차 + 주택 4개층 이하 (다세대·연립의 층수 기준).
 *  - 각 층 바닥면적 ≤ 대지 × 건폐율, 전용·일반주거지역은 정북 일조사선
 *    (`northSetback`, 시 건축조례 기준)으로 위층이 줄어든다. 대지는 정사각형으로 본다.
 *  - 주택 연면적 합계 ≤ 대지 × 용적률 (필로티 주차장은 용적률 산정에서 제외).
 *  - 주차: 시 조례의 세대당 대수 (src/lib/develop/rules.ts). 필로티 1대당 약 18㎡(통로 포함), 대지의 15%는 조경·출입로.
 *  - 세대 면적: 방3·화2 = 전용 59㎡, 방2·화1 = 전용 42㎡ (벽체는 서비스 면적으로 흡수), 층마다 계단실 15㎡.
 */

import { PARKING, homeParking, residentialFar } from "@/lib/develop/rules";
import type { AuctionLand, LandParcel } from "./types";

export interface ZoneRule {
  bcr: number;
  far: number;
  /** 서울시 한시 상향 용적률 (2025-05-19 시행, 3년) */
  farTemp?: number;
  /** 공동주택(다세대) 가능 여부 */
  apartmentOk: boolean;
  /** 정북 일조사선 적용 (전용·일반주거지역) */
  sunlight: boolean;
}

export type City = "서울" | "인천" | "수원" | "성남" | "부천" | "하남" | "과천";

// 도시계획조례 건폐율/용적률 (%) — 서울 제44·48조, 인천, 수원, 성남 제66·67조, 부천, 하남 제50·53조, 과천 제54·58조 (2026 시행본 요약).
const T: Record<string, Partial<Record<City, [number, number]>>> = {
  제1종전용주거지역: { 서울: [50, 100], 인천: [50, 80], 수원: [40, 100], 성남: [50, 100], 부천: [50, 100], 하남: [50, 100], 과천: [50, 100] },
  제2종전용주거지역: { 서울: [40, 120], 인천: [50, 120], 수원: [30, 150], 성남: [50, 120], 부천: [50, 120], 하남: [50, 150], 과천: [50, 150] },
  제1종일반주거지역: { 서울: [60, 150], 인천: [60, 200], 수원: [60, 200], 성남: [60, 160], 부천: [60, 190], 하남: [60, 200], 과천: [60, 200] },
  제2종일반주거지역: { 서울: [60, 200], 인천: [60, 250], 수원: [60, 250], 성남: [60, 210], 부천: [60, 230], 하남: [60, 250], 과천: [60, 250] },
  제3종일반주거지역: { 서울: [50, 250], 인천: [50, 300], 수원: [40, 300], 성남: [50, 280], 부천: [50, 280], 하남: [50, 300], 과천: [50, 300] },
  준주거지역: { 서울: [60, 400], 인천: [60, 500], 수원: [70, 400], 성남: [70, 400], 부천: [60, 400], 하남: [70, 500], 과천: [70, 500] },
  일반상업지역: { 서울: [60, 800], 인천: [70, 1000], 수원: [80, 800], 성남: [80, 800], 부천: [60, 800], 하남: [80, 1300], 과천: [80, 1300] },
  근린상업지역: { 서울: [60, 600], 인천: [70, 700], 수원: [70, 600], 성남: [70, 600], 부천: [60, 600], 하남: [70, 900], 과천: [70, 900] },
  준공업지역: { 서울: [60, 400], 인천: [70, 400], 수원: [60, 400], 성남: [70, 400], 부천: [60, 400], 하남: [70, 400], 과천: [70, 400] },
  자연녹지지역: { 서울: [20, 50], 인천: [20, 80], 수원: [20, 100], 성남: [20, 100], 부천: [20, 80], 하남: [20, 100], 과천: [20, 60] },
  생산녹지지역: { 서울: [20, 50], 인천: [20, 80], 수원: [20, 100], 성남: [20, 50], 부천: [20, 50], 하남: [20, 100], 과천: [20, 50] },
  계획관리지역: { 인천: [40, 100], 수원: [40, 100], 성남: [40, 100], 부천: [40, 100], 하남: [40, 100], 과천: [40, 100] },
};

const ZONES = Object.keys(T);
export const ZONE_RE = new RegExp(`(${ZONES.join("|")})`, "g");

export function cityOf(address: string): City | null {
  if (address.startsWith("서울")) return "서울";
  if (address.startsWith("인천")) return "인천";
  for (const c of ["수원", "성남", "부천", "하남", "과천"] as City[]) if (address.includes(`${c}시`)) return c;
  return null;
}

export function zoneRule(zone: string, city: City): ZoneRule | null {
  const v = T[zone]?.[city];
  if (!v) return null;
  const rule: ZoneRule = {
    bcr: v[0],
    far: v[1],
    apartmentOk: zone !== "제1종전용주거지역",
    sunlight: /주거지역$/.test(zone) && zone !== "준주거지역",
  };
  if (city === "서울" && zone === "제2종일반주거지역") rule.farTemp = 250;
  if (city === "서울" && zone === "제3종일반주거지역") rule.farTemp = 300;
  return rule;
}

/**
 * 건축법 제61조제1항 (법률 제21880호, 2026-11-12 시행): 높이 10m 초과 17m 이하는 높이의 1/2 → 5m 이상.
 * 실제 거리는 시 건축조례가 정한다. 조례가 새 기준으로 개정된 시만 적는다 (2026-12-31 국가법령정보센터 확인:
 * 서울 제35조, 성남 제27조, 부천 제30조, 과천 제31조; 인천 제32조, 수원 제41조, 하남 제34조는 옛 문구).
 */
const SUNLIGHT_5M: ReadonlySet<City> = new Set<City>(["서울", "성남", "부천", "과천"]);

/** 높이 h(m)인 부분을 정북 인접 대지경계선에서 띄우는 거리(m). `relaxed`: 10~17m 구간 5m 기준. */
export function northSetback(h: number, relaxed: boolean): number {
  if (h <= 10) return 1.5;
  return relaxed && h <= 17 ? 5 : h / 2;
}

/** 한 층이 가질 수 있는 최대 바닥면적 ㎡: 건폐율과, 윗면 높이 `top`에서의 정북 이격 중 작은 쪽. */
export function floorCapacity(zone: string, city: City, landArea: number, top: number, relaxed = SUNLIGHT_5M.has(city)): number {
  const rule = zoneRule(zone, city);
  if (!rule) return 0;
  const side = Math.sqrt(landArea);
  const north = rule.sunlight ? northSetback(top, relaxed) : 0.5;
  return Math.min((landArea * rule.bcr) / 100, Math.max(0, side - north - SIDE_GAP) * Math.max(0, side - SIDE_GAP));
}

export interface UnitType {
  key: "A" | "B";
  label: string;
  exclusive: number;
}
export const UNIT_TYPES: UnitType[] = [
  { key: "A", label: "방3·화2", exclusive: 59 },
  { key: "B", label: "방2·화1", exclusive: 42 },
];

export interface FloorPlan {
  floor: number;
  /** 바닥면적 ㎡ */
  area: number;
  units: number;
}

export interface Scenario {
  type: UnitType;
  units: number;
  floors: FloorPlan[];
  parkingNeeded: number;
  parkingCapacity: number;
  /** 세대수를 막은 조건 */
  limit: "용적률" | "건폐율·일조·4개층" | "주차";
  gfa: number;
}

export interface DesignResult {
  zone: string;
  city: string;
  landArea: number;
  roadWidth: number | null;
  bcr: number;
  far: number;
  farBase: number;
  tempApplied: boolean;
  /** 정북 일조 10~17m 구간에 5m 기준을 썼는지. 일조사선이 없는 지역은 null */
  sunlight5m: boolean | null;
  maxGfa: number;
  scenarios: Scenario[];
  warnings: string[];
  assumptions: string[];
}

const PILOTI_H = 3.0;
const FLOOR_H = 2.9;
const CORE = 15;
const SIDE_GAP = 1.0;
const STALL = 18;

export function designSite(input: { zone: string; city: City; landArea: number; roadWidth: number | null; blindLot?: boolean; useTemp?: boolean; sunlight5m?: boolean }): DesignResult | null {
  const rule = zoneRule(input.zone, input.city);
  if (rule && input.useTemp === false) delete rule.farTemp;
  if (!rule || input.landArea <= 0) return null;
  const L = input.landArea;
  const relaxed = input.sunlight5m ?? SUNLIGHT_5M.has(input.city);
  const far = residentialFar(input.zone, input.city, rule.farTemp ?? rule.far);
  const warnings: string[] = [];
  if (!rule.apartmentOk) warnings.push("제1종전용주거지역은 다세대(공동주택)를 지을 수 없고 단독·다가구만 가능합니다.");
  if (input.blindLot) warnings.push("맹지로 표시되어 있습니다. 도로(통상 폭 4m 이상)에 2m 이상 접하지 않으면 건축허가가 나지 않습니다.");
  else if (input.roadWidth != null && input.roadWidth < 4) warnings.push(`접한 도로 폭이 약 ${input.roadWidth}m 입니다. 4m 미만이면 건축선 후퇴로 대지면적이 줄어듭니다.`);
  if (/녹지|관리/.test(input.zone)) warnings.push("녹지·관리지역은 용적률이 낮고 4층 이하만 가능해 사업성이 낮습니다.");
  if (rule.far > 400) warnings.push("용적률이 높은 지역이라 5층 이상(도시형생활주택·오피스텔)이 더 유리할 수 있습니다. 여기서는 빌라(주택 4개층) 기준으로만 계산했습니다.");

  const maxGfa = (L * far) / 100;
  const floors: { floor: number; area: number }[] = [];
  let sum = 0;
  for (let f = 1; f <= 4; f++) {
    const top = PILOTI_H + FLOOR_H * f;
    const area = Math.min(floorCapacity(input.zone, input.city, L, top, relaxed), maxGfa - sum);
    if (area < CORE + 25) break;
    floors.push({ floor: f, area: Math.round(area) });
    sum += area;
  }
  const parkingCapacity = Math.max(0, Math.floor((L * 0.85 - 15) / STALL));

  const scenarios: Scenario[] = UNIT_TYPES.map((type) => {
    const per = type.exclusive;
    const cars = homeParking(input.city, per);
    let plan = floors.map((f) => ({ ...f, units: Math.max(0, Math.floor((f.area - CORE) / per)) }));
    const byArea = plan.reduce((a, f) => a + f.units, 0);
    const byParking = Math.floor(parkingCapacity / cars + 1e-9);
    let units = Math.min(byArea, byParking);
    // Drop units from the top floors when parking is short.
    if (units < byArea) {
      let cut = byArea - units;
      plan = [...plan].reverse().map((f) => {
        const d = Math.min(cut, f.units);
        cut -= d;
        return { ...f, units: f.units - d };
      }).reverse();
    }
    plan = plan.filter((f) => f.units > 0);
    units = plan.reduce((a, f) => a + f.units, 0);
    const gfaUsed = plan.reduce((a, f) => a + f.area, 0);
    const limit: Scenario["limit"] = units < byArea ? "주차" : sum >= maxGfa - 1 ? "용적률" : "건폐율·일조·4개층";
    return { type, units, floors: plan, parkingNeeded: Math.ceil(units * cars - 1e-9), parkingCapacity, limit, gfa: Math.round(gfaUsed) };
  });

  if (rule.sunlight && !relaxed) {
    const after = designSite({ ...input, sunlight5m: true })!.scenarios;
    const more = scenarios.flatMap((s, i) => (after[i].units > s.units ? [`${s.type.label} ${s.units} → ${after[i].units}세대`] : []));
    warnings.push(
      `${input.city}시 건축조례는 아직 옛 일조 기준(10m 초과는 높이의 1/2)이라 그대로 계산했습니다. 법은 2026-11-12부터 10~17m 구간을 5m로 완화했습니다. ` +
        (more.length ? `조례가 개정되면 ${more.join(", ")}로 늘어날 수 있습니다.` : "이 땅은 조례가 개정되어도 세대수가 같습니다.") +
        " 적용 기준은 건축과에 확인하세요.",
    );
  }

  return {
    zone: input.zone,
    city: input.city,
    landArea: L,
    roadWidth: input.roadWidth,
    bcr: rule.bcr,
    far,
    farBase: rule.far,
    tempApplied: rule.farTemp != null,
    sunlight5m: rule.sunlight ? relaxed : null,
    maxGfa: Math.round(maxGfa),
    scenarios,
    warnings,
    assumptions: [
      "1층 필로티 주차 + 주택 4개층 (다세대·연립 기준)",
      rule.sunlight ? `정북 일조사선: 높이 10m 이하 1.5m, ${relaxed ? "10m 초과 17m 이하 5m, 17m 초과" : "10m 초과"}는 높이의 1/2 이격 (${input.city}시 건축조례, 2026-12-31 확인. 대지를 정사각형·정북 인접으로 가정)` : "일조사선 미적용 지역",
      `세대당 주차 ${homeParking(input.city, 59)}대 (전용 60㎡ 이하, ${PARKING[input.city].unverified ? "조례를 확인하지 못해 엄격하게 잡음" : `${input.city}시 조례`}), 필로티 1대당 약 18㎡, 대지의 15%는 조경·출입로`,
      "방3·화2 전용 59㎡, 방2·화1 전용 42㎡, 층마다 계단실 15㎡",
      "2026-11-12 시행 건축법 시행령: 다세대 주택 바닥면적 합계 660㎡ → 1,000㎡ (넘으면 연립주택)",
    ],
  };
}

/** "로폭 약 6미터" … → 가장 넓은 도로 폭(m). */
export function roadWidthOf(text: string): number | null {
  const ws = [...text.matchAll(/(?:로폭|폭)\s*약?\s*(\d+(?:\.\d+)?)\s*(?:미터|m|M|ｍ)/g)].map((m) => Number(m[1]));
  if (ws.length) return Math.max(...ws);
  if (/세로|소로/.test(text)) return /세로/.test(text) ? 4 : 8;
  return null;
}

export const ZONE_NAMES = ZONES;
export const zonesFor = (city: City) => ZONES.filter((z) => T[z][city]);
/** 남·동·서 이격 합계: 남북 방향 1m, 동서 방향 합 1m */
export const DESIGN_CONST = { PILOTI_H, FLOOR_H, SIDE_GAP };

/** Raw land rows from the 옥션원 detail page (scripts collect these) → AuctionLand. */
export function parseLand(rows: { jibun: string; use: string; area: string; price: string }[], position: string): AuctionLand | null {
  const parcels: LandParcel[] = rows.map((r) => {
    const a = r.area.match(/^\s*([가-힣]+)?\s*([\d,.]+)\s*㎡/);
    const zones = r.use.match(ZONE_RE) ?? [];
    const p = r.price.replace(/[^\d]/g, "");
    return {
      jibun: r.jibun,
      jimok: a?.[1] ?? null,
      area: a ? Number(a[2].replace(/,/g, "")) : null,
      zone: zones[0] ?? null,
      uses: r.use,
      price: p ? Number(p) : null,
    };
  });
  if (!parcels.length && !position) return null;
  const main = [...parcels].sort((x, y) => (y.area ?? 0) - (x.area ?? 0))[0];
  return { parcels, zone: main?.zone ?? null, roadWidth: roadWidthOf(position), blindLot: /맹지/.test(position) };
}
