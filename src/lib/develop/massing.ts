/*
 * 용도별 규모 추정: 건폐율·용적률·정북일조·주차를 모두 만족하는 가장 큰 연면적. Pure.
 * design.ts(빌라 세대수 추정)와 같은 가정(정사각형 대지, 정북 인접)을 쓰는 개략 검토다.
 */
import { DESIGN_CONST, designSite, floorCapacity, zoneRule, type City, type DesignResult, type Scenario } from "@/lib/auctions/design";
import { PARKING, facilityParking, homeParking, permission, residentialFar, type Permission, type UseKey } from "./rules";

export interface MassInput {
  zone: string;
  city: City;
  landArea: number;
  roadWidth: number | null;
  /** 서울 제2·3종 한시 상향 적용 (기본 true) */
  useTemp?: boolean;
  /** 비주거에 지하 1층을 만들지 (용적률에는 안 들어간다) */
  basement?: boolean;
  /** 기계식 주차탑을 쓰는 안 (상업·준주거·준공업지역의 비주거만) */
  tower?: boolean;
}

export interface MassFloor {
  /** -1 = 지하 1층, 1 = 1층 */
  level: number;
  area: number;
  kind: "retail" | "office" | "home" | "officetel" | "hotel" | "parking";
  units?: number;
}

export interface Mass {
  use: UseKey;
  permission: Permission;
  floors: MassFloor[];
  /** 용적률에 들어가는 지상 연면적 */
  farGfa: number;
  /** 지하와 필로티 주차를 포함한 공사 면적 */
  buildGfa: number;
  basementGfa: number;
  farPct: number;
  farLimit: number;
  height: number;
  parking: number;
  /** 기계식 주차탑에 넣는 대수 (0 = 1층 자주식) */
  towerCars: number;
  /** 세대 또는 객실 수 */
  units: number;
  unitLabel: string;
  /** 세대당 전용면적 */
  unitArea: number | null;
  limit: string;
}

const FLOOR_H: Record<"retail" | "office" | "officetel" | "hotel", number> = { retail: 3.6, office: 3.6, officetel: 3.2, hotel: 3.3 };
const FIRST_H = 4.2;
/** 전용 24㎡ 원룸형 오피스텔, 전용률 50% */
const OFFICETEL = { unit: 24, ratio: 0.5 };
/** 객실 1개에 필요한 연면적 (객실 18㎡ + 복도·로비·설비) */
const HOTEL_GFA_PER_ROOM = 33;

/** 기계식 주차탑 한 기: 바닥 50㎡에 40대까지 (가정). 주차 면적은 용적률에 들어가지 않는다. */
const TOWER = { area: 50, cars: 40 };
export const towerAllowed = (zone: string) => /상업|준주거|준공업/.test(zone);

/** 주차 n대에 드는 땅: 8대까지는 도로를 차로로 쓰는 자주식, 그 위는 내부 차로 포함. */
export const parkingLand = (n: number) => (n <= 8 ? n * 18 : 144 + (n - 8) * 28);

const maxFloors = (zone: string) => (/제1종일반|녹지|관리|전용주거/.test(zone) ? 4 : 15);

export function massing(use: UseKey, input: MassInput): Mass | null {
  const rule = zoneRule(input.zone, input.city);
  if (!rule || input.landArea <= 0) return null;
  const p = permission(use, input.zone, input.city, input.roadWidth);
  if (p.status === "no") return null;
  if (use !== "multi" && use !== "mixed") return facilityMass(use, input, p);
  // 세대 구성과 주거 층수를 바꿔 가며 연면적이 가장 큰 안을 고른다 (상가주택은 주거를 줄여야 1층 상가가 들어갈 때가 있다).
  const d = designSite(input);
  if (!d) return null;
  const most = maxFloors(input.zone) === 4 && use === "mixed" ? 3 : 4;
  const plans = d.scenarios.flatMap((s) => (use === "multi" ? [most] : [most, most - 1, most - 2]).map((n) => homeMass(use, input, p, d, s, n)));
  return plans.filter((m) => m !== null).sort((a, b) => b.farGfa - a.farGfa || b.units * (b.unitArea ?? 0) - a.units * (a.unitArea ?? 0))[0] ?? null;
}

function homeMass(use: "multi" | "mixed", input: MassInput, p: Permission, d: DesignResult, plan: Scenario, most: number): Mass | null {
  const { city, landArea: L } = input;
  const farLimit = d.far;
  const cap = (L * farLimit) / 100;
  const homes: MassFloor[] = [];
  let sum = 0;
  for (const f of plan.floors.slice(0, most)) {
    const area = Math.min(f.area, cap - sum);
    const units = area >= f.area ? f.units : Math.max(0, Math.floor((area - 15) / plan.type.exclusive));
    if (!units) break;
    homes.push({ level: f.floor + 1, area: Math.round(area), kind: "home", units });
    sum += area;
  }
  const units = homes.reduce((a, f) => a + (f.units ?? 0), 0);
  if (!units) return null;
  let parking = Math.ceil(units * homeParking(city, plan.type.exclusive) - 1e-9);
  const ground = L * 0.85 - 15;
  const first: MassFloor[] = [];
  let shop = 0;
  if (use === "mixed") {
    // 1층에서 주차를 뺀 나머지를 상가로. 상가가 요구하는 주차까지 맞을 때까지 줄인다.
    shop = Math.min((L * d.bcr) / 100 - 15, cap - sum);
    while (shop > 0 && shop + parkingLand(parking + facilityParking(shop, PARKING[city].retail)) > ground) shop -= 2;
    if (shop < 30) return null;
    parking += facilityParking(shop, PARKING[city].retail);
    first.push({ level: 1, area: Math.round(shop), kind: "retail" });
  }
  const pilotis = Math.max(0, Math.round((homes[0]?.area ?? 0) - shop));
  if (pilotis > 0) first.push({ level: 1, area: pilotis, kind: "parking" });
  const farGfa = Math.round(sum + shop);
  return {
    use, permission: p, floors: [...first, ...homes], farGfa, buildGfa: farGfa + pilotis, basementGfa: 0,
    farPct: (farGfa / L) * 100, farLimit, height: DESIGN_CONST.PILOTI_H + DESIGN_CONST.FLOOR_H * homes.length, parking, towerCars: 0, units,
    unitLabel: "세대", unitArea: plan.type.exclusive,
    limit: farGfa >= cap - 2 ? "용적률" : plan.limit === "주차" ? "주차" : "건폐율·일조·층수",
  };
}

function facilityMass(use: "retail" | "office" | "officetel" | "hotel", input: MassInput, p: Permission): Mass | null {
  const { zone, city, landArea: L } = input;
  const rule = zoneRule(zone, city)!;
  const base100 = input.useTemp === false ? rule.far : (rule.farTemp ?? rule.far);
  const farLimit = use === "officetel" ? residentialFar(zone, city, base100) : base100;
  const cap = Math.min((L * farLimit) / 100, p.maxGfa ? p.maxGfa - 1 : Infinity);
  if (input.tower && !towerAllowed(zone)) return null;
  const footprint = (L * rule.bcr) / 100;
  const caps: number[] = [];
  const top = (level: number) => FIRST_H + FLOOR_H[use] * (level - 1);
  for (let level = 1; level <= maxFloors(zone); level++) {
    const a = floorCapacity(zone, city, L, top(level));
    if (a < 50) break;
    caps.push(a);
  }
  const base = input.basement === false ? 0 : Math.round(Math.min(L * 0.6, caps[0] ?? 0));
  const perCar = use === "retail" ? PARKING[city].retail : use === "hotel" ? PARKING[city].hotel : PARKING[city].office;
  const unitsOf = (gfa: number) => (use === "officetel" ? Math.floor((gfa * OFFICETEL.ratio) / OFFICETEL.unit) : use === "hotel" ? Math.floor(gfa / HOTEL_GFA_PER_ROOM) : 0);
  const cars = (gfa: number) => (use === "officetel" ? Math.ceil(unitsOf(gfa) * homeParking(city, OFFICETEL.unit) - 1e-9) : facilityParking(gfa + base, perCar));

  // 주차탑도 건축면적이라 각 층이 그만큼 줄어든다. 필요한 대수에 맞춰 탑 수를 늘려 가며 맞춘다.
  if (input.tower) {
    let towers = 1;
    const fit = () => caps.map((c) => Math.min(c, footprint - TOWER.area * towers));
    while (towers < 6 && cars(Math.min(cap, fit().reduce((x, y) => x + y, 0))) > towers * TOWER.cars) towers++;
    const cut = fit();
    if ((cut[0] ?? 0) < 50) return null;
    caps.splice(0, caps.length, ...cut);
  }
  const upper = caps.slice(1).reduce((a, b) => a + b, 0);
  let parkingBound = false;
  for (let gfa = Math.min(cap, upper + (caps[0] ?? 0)); gfa >= 60; gfa -= 2) {
    const parking = cars(gfa);
    const first = input.tower ? caps[0] : Math.min(caps[0], L * 0.85 - parkingLand(parking));
    if (first < 25 || first + upper < gfa) {
      parkingBound = true;
      continue;
    }
    const floors: MassFloor[] = base ? [{ level: -1, area: base, kind: use === "retail" ? "retail" : "parking" }] : [];
    let left = gfa;
    for (let i = 0; i < caps.length && left > 1; i++) {
      const area = Math.min(left, i === 0 ? first : caps[i]);
      // 40㎡도 안 되는 꼭대기 층은 짓지 않는다.
      if (i > 0 && area < 40) break;
      floors.push({ level: i + 1, area: Math.round(area), kind: i === 0 && use === "officetel" ? "retail" : use });
      left -= area;
    }
    if (base && use !== "retail") floors[0].kind = use === "hotel" ? "hotel" : use === "office" ? "office" : "parking";
    const above = floors.filter((f) => f.level > 0);
    const farGfa = above.reduce((a, f) => a + f.area, 0);
    // 오피스텔 1층은 상가라 세대 수에서 뺀다. 주차는 실제 구성으로 다시 센다 (위에서 넉넉하게 잡은 값보다 작다).
    const shop = use === "officetel" ? (above[0]?.area ?? 0) : 0;
    const need = cars(farGfa - shop) + facilityParking(shop, PARKING[city].retail);
    return {
      use, permission: p, floors, farGfa, buildGfa: farGfa + base, basementGfa: base, farPct: (farGfa / L) * 100, farLimit,
      height: top(above.length), parking: need, towerCars: input.tower ? need : 0, units: unitsOf(farGfa - shop), unitLabel: use === "hotel" ? "객실" : "실",
      unitArea: use === "officetel" ? OFFICETEL.unit : null,
      limit: parkingBound ? "주차" : gfa >= cap - 2 ? (p.maxGfa && cap === p.maxGfa - 1 ? "용도 면적 상한" : "용적률") : "건폐율·일조·층수",
    };
  }
  return null;
}
