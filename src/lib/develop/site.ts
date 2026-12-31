/*
 * 주소 하나의 토지·건축물 정보: types and pure parsers for VWorld (토지이용계획·토지특성) and 건축물대장.
 * Fetching is in src/lib/land.ts (server only).
 */
import { ZONE_RE } from "@/lib/auctions/design";

/** 자료원 하나의 결과: nokey = 인증키 없음(미신청), empty = 자료 없음 */
export type SourceState = "ok" | "empty" | "nokey" | "error";

export interface LandInfo {
  jimok: string | null;
  area: number | null;
  zones: string[];
  /** 조례 기준을 넣지 않아 계산하지 못하는 용도지역 이름 (중심상업지역, 보전관리지역 …) */
  otherZone: string | null;
  /** 지역·지구 전체 이름 */
  uses: string[];
  /** 도로접면 (소로한면 …) */
  road: string | null;
  roadWidth: number | null;
  blindLot: boolean;
  shape: string | null;
  slope: string | null;
  /** 개별공시지가 원/㎡ */
  price: number | null;
  priceYear: string | null;
}

export interface BuildingInfo {
  name: string | null;
  mainUse: string;
  structure: string | null;
  approvedOn: string | null;
  floorsUp: number;
  floorsDown: number;
  height: number | null;
  platArea: number | null;
  archArea: number | null;
  totalArea: number;
  /** 용적률 산정 연면적 */
  farArea: number | null;
  /** % — 대장 값, 비어 있으면 면적으로 계산 */
  bcr: number | null;
  far: number | null;
  parking: number;
  elevators: number;
  households: number;
  /** 같은 필지의 동 수 */
  count: number;
}

export interface SiteInfo {
  address: string;
  pnu: string;
  lat: number;
  lng: number;
  regionCode: string;
  land: LandInfo | null;
  /** 지구단위계획구역 이름 (계획 내용은 API 로 제공되지 않는다) */
  districtPlans: string[];
  building: BuildingInfo | null;
  sources: { land: SourceState; district: SourceState; building: SourceState };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v == null ? "" : String(v).trim());
/** 토지특성은 값이 없으면 "지정되지않음"을 준다. */
const known = (v: unknown) => (/^지정되지\s*않음$/.test(str(v)) ? "" : str(v)) || null;
/** 0 은 대장에서 "값 없음"으로 쓰인다. */
const pos = (v: unknown) => {
  const n = Number(str(v).replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
export const asList = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : v && typeof v === "object" ? [v as Row] : []);

/** 법정동코드 10자리 + 산 여부 + 본번 4 + 부번 4 */
export function makePnu(bCode: string, mountain: boolean, main: string, sub: string): string | null {
  const pnu = `${bCode}${mountain ? 2 : 1}${main.padStart(4, "0")}${(sub || "0").padStart(4, "0")}`;
  return /^\d{19}$/.test(pnu) && Number(main) > 0 ? pnu : null;
}

/** 토지특성의 도로접면 분류 → 폭(m)의 하한. 광대 25m 이상, 중로 12~25m, 소로 8~12m, 세로 8m 미만. */
export function roadOf(name: string): { width: number | null; blind: boolean } {
  if (/맹지/.test(name)) return { width: null, blind: true };
  if (/광대/.test(name)) return { width: 25, blind: false };
  if (/중로/.test(name)) return { width: 12, blind: false };
  if (/소로/.test(name)) return { width: 8, blind: false };
  if (/세로/.test(name)) return { width: /불/.test(name) ? 2 : 4, blind: false };
  return { width: null, blind: false };
}

export function parseLand(useRows: Row[], charRows: Row[]): LandInfo | null {
  // 1 = 포함, 2 = 저촉, 3 = 접합: 접하기만 한 지역·지구는 이 땅의 규제가 아니다.
  const uses = [...new Set(useRows.filter((r) => str(r.cnflcAt) !== "3").map((r) => str(r.prposAreaDstrcCodeNm) + (str(r.cnflcAt) === "2" ? "(저촉)" : "")))].filter(Boolean);
  const c = [...charRows].sort((a, b) => str(b.stdrYear).localeCompare(str(a.stdrYear)) || str(b.stdrMt).localeCompare(str(a.stdrMt)))[0];
  if (!uses.length && !c) return null;
  const fromUses = uses.filter((u) => !u.endsWith("(저촉)")).flatMap((u) => u.match(ZONE_RE) ?? []);
  const fromChar = [str(c?.prposArea1Nm), str(c?.prposArea2Nm)].flatMap((u) => u.match(ZONE_RE) ?? []);
  const zones = [...new Set(fromChar.length ? [...fromChar, ...fromUses] : fromUses)];
  const road = known(c?.roadSideCodeNm);
  const r = roadOf(road ?? "");
  return {
    jimok: str(c?.lndcgrCodeNm) || null,
    area: pos(c?.lndpclAr),
    zones,
    otherZone: zones.length ? null : known(c?.prposArea1Nm),
    uses, road, roadWidth: r.width, blindLot: r.blind,
    shape: known(c?.tpgrphFrmCodeNm),
    slope: known(c?.tpgrphHgCodeNm),
    price: pos(c?.pblntfPclnd),
    priceYear: str(c?.stdrYear) || null,
  };
}

const ymd = (v: unknown) => str(v).replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");

/**
 * 표제부(동별)와 총괄표제부 → 필지 전체의 건물. 부속건물은 면적에만 더한다.
 * 여러 필지에 걸친 단지는 대표 지번에 총괄표제부만 있기도 하다 (수원시청): 그때는 층수를 모른다(0).
 */
export function parseBuilding(titleRows: Row[], recaps: Row[]): BuildingInfo | null {
  const titles = titleRows.length ? titleRows : recaps.slice(0, 1);
  if (!titles.length) return null;
  const area = (r: Row) => pos(r.totArea) ?? 0;
  const main = [...titles].sort((a, b) => area(b) - area(a))[0];
  const sum = (k: string) => titles.reduce((a, r) => a + (pos(r[k]) ?? 0), 0);
  const recap = recaps[0];
  const plat = pos(recap?.platArea) ?? pos(main.platArea);
  const arch = pos(recap?.archArea) ?? (sum("archArea") || null);
  const farArea = pos(recap?.vlRatEstmTotArea) ?? (sum("vlRatEstmTotArea") || null);
  const pct = (a: number | null) => (a && plat ? Math.round((a / plat) * 10000) / 100 : null);
  const single = titles.length === 1 ? main : undefined;
  const date = ymd(main.useAprDay);
  return {
    name: str(main.bldNm) || null,
    mainUse: str(main.mainPurpsCdNm) || "용도 미상",
    structure: str(main.strctCdNm) || null,
    approvedOn: /^\d{4}-\d\d-\d\d$/.test(date) ? date : null,
    floorsUp: pos(main.grndFlrCnt) ?? 0,
    floorsDown: pos(main.ugrndFlrCnt) ?? 0,
    height: pos(main.heit),
    platArea: plat,
    archArea: arch,
    totalArea: pos(recap?.totArea) ?? sum("totArea"),
    farArea,
    bcr: pos(recap?.bcRat) ?? pos(single?.bcRat) ?? pct(arch),
    far: pos(recap?.vlRat) ?? pos(single?.vlRat) ?? pct(farArea),
    parking: pos(recap?.totPkngCnt) ?? sum("indrMechUtcnt") + sum("oudrMechUtcnt") + sum("indrAutoUtcnt") + sum("oudrAutoUtcnt"),
    elevators: sum("rideUseElvtCnt"),
    households: sum("hhldCnt") + sum("fmlyCnt"),
    count: titleRows.length || (pos(recap?.mainBldCnt) ?? 1),
  };
}

/** 설계나 허가에 영향을 주는 지역·지구 → 설명 */
const FLAGS: [RegExp, string][] = [
  [/지구단위계획구역/, "지구단위계획구역입니다. 허용 용도, 용적률, 높이, 건축선이 따로 정해져 있어 아래 계산과 다를 수 있습니다. 구청 도시계획과나 토지이음의 고시문에서 계획을 확인하세요."],
  [/개발제한구역/, "개발제한구역이라 신축이 원칙적으로 막혀 있습니다."],
  [/정비구역|재정비촉진지구|정비예정/, "정비구역이나 재정비촉진지구라 건축허가가 제한될 수 있습니다."],
  [/고도지구|최고고도/, "고도지구라 높이가 제한됩니다. 이 계산에는 반영되지 않았습니다."],
  [/최고높이/, "가로구역별 최고높이 제한지역입니다. 정해진 높이는 구청에서 확인해야 하고, 이 계산에는 반영되지 않았습니다."],
  [/비행안전/, "비행안전구역이라 높이가 제한되거나 군과 협의가 필요할 수 있습니다. 이 계산에는 반영되지 않았습니다."],
  [/(상대|절대)보호구역|교육환경/, "학교 주변 교육환경보호구역입니다. 숙박시설은 금지되거나 심의가 필요합니다."],
  [/역사문화환경|문화재|문화유산|국가유산/, "국가유산 주변이라 높이와 외관 심의가 필요할 수 있습니다."],
  [/경관지구|경관관리/, "경관 관련 구역이라 높이나 외관이 제한될 수 있습니다."],
  [/도로.*저촉|저촉/, "도시계획시설에 걸리는 부분이 있어 실제 쓸 수 있는 대지가 줄어들 수 있습니다."],
  [/토지거래계약에관한허가구역|토지거래허가/, "토지거래허가구역입니다. 거래 유형과 면적에 따라 허가가 필요합니다. 경매 취득은 허가 대상이 아닙니다."],
];
export function siteFlags(uses: string[], districtPlans: string[]): string[] {
  const all = [...uses, ...(districtPlans.length ? ["지구단위계획구역"] : [])].join(",").replace(/\s/g, "");
  return FLAGS.filter(([re]) => re.test(all)).map(([, text]) => text);
}
