/*
 * 수지와 타당성: 용도별 신축 수지, 기존 건물 용적률 검토, 리모델링과 신축 비교. Pure, 금액은 만원.
 * 기본값은 2026-12-31 조사. 근거가 없는 값은 BASIS 에 "가정"이라고 적고, 화면에서 모두 고칠 수 있다.
 * 개략 검토이며 투자 조언이 아니다.
 */
import { zoneRule, type City } from "@/lib/auctions/design";
import { SQM_PER_PYEONG } from "@/lib/pricing";
import { massing, type Mass, type MassInput } from "./massing";
import { USE_KEYS, permission, type UseKey } from "./rules";

export interface Assumptions {
  /** 신축 공사비, 만원/평 (주차층·지하를 포함한 공사 면적 기준) */
  cost: Record<UseKey, number>;
  /** 지하층 공사비 할증 % */
  basementExtra: number;
  /** 기계식 주차탑 만원/대 */
  towerCost: number;
  /** 철거비 만원/평 */
  demolition: number;
  /** 리모델링 공사비 ÷ 신축 공사비 % */
  remodelRatio: number;
  /** 설계·감리, 예비비: 공사비의 % */
  design: number;
  contingency: number;
  /** 부담금·명도·보유세 등: 공사비의 % */
  misc: number;
  /** 토지 취득세 % */
  acquisitionTax: number;
  /** 신축 건물 취득세(원시취득) % */
  newBuildTax: number;
  /** 매각·분양 비용: 매출의 % */
  selling: number;
  /** 대출 금리 %, 토지 대출 비율 %, 공사비 대출 비율 %, 취급수수료 % */
  rate: number;
  landLtv: number;
  buildLtv: number;
  loanFee: number;
  /** 사업 기간 (개월) */
  months: number;
  remodelMonths: number;
  /** 새 집 분양가, 새 오피스텔 분양가: 만원/전용평. null = 자료 없음 */
  salePrice: number | null;
  officetelPrice: number | null;
  /** 1층 상가 월 임대료 만원/㎡, 위층과 지하의 1층 대비 %, 사무실 월 임대료 */
  shopRent: number;
  upperRent: number;
  basementRent: number;
  officeRent: number;
  /** 상권 보정 %: 상권 평균 임대료 대비 이 땅의 수준 */
  rentLevel: number;
  /** 임대 면적 ÷ 연면적 %, 공실률 %, 운영비 % */
  rentable: number;
  vacancy: number;
  officeVacancy: number;
  opex: number;
  /** 건물 가격 = 순수익 ÷ 이 비율 % */
  capRate: number;
  /** 호텔: 1박 요금(만원), 객실 가동률 %, 영업이익률 %, 자본환원율 % */
  adr: number;
  occupancy: number;
  hotelMargin: number;
  hotelCap: number;
  /** 리모델링한 건물의 가치 ÷ 새 건물 % */
  remodelValue: number;
}

type Region3 = "서울" | "인천" | "경기";
const region3 = (c: City): Region3 => (c === "서울" || c === "인천" ? c : "경기");
/** 한국부동산원 상업용부동산 임대동향 2026년 3분기 (중대형 상가 1층, 사무실) · 호텔업 운영현황 2023 */
const MARKET: Record<Region3, { shop: number; upper: number; base: number; vacancy: number; office: number; officeVacancy: number; adr: number; occ: number; cap: number }> = {
  서울: { shop: 5.71, upper: 40, base: 27, vacancy: 9.9, office: 2.92, officeVacancy: 5.4, adr: 11, occ: 78, cap: 4 },
  인천: { shop: 2.49, upper: 41, base: 26, vacancy: 14.8, office: 0.82, officeVacancy: 12.5, adr: 5.7, occ: 52, cap: 5.5 },
  경기: { shop: 2.67, upper: 40, base: 28, vacancy: 12, office: 1.74, officeVacancy: 8.8, adr: 7.5, occ: 69, cap: 5 },
};

export function defaults(city: City, zone: string, villaPrice: number | null): Assumptions {
  const m = MARKET[region3(city)];
  return {
    cost: { multi: 770, mixed: 770, retail: 800, office: 1000, officetel: 730, hotel: 960 },
    basementExtra: 40, towerCost: 3000, demolition: 60, remodelRatio: 70, design: 6, contingency: 7, misc: 3,
    acquisitionTax: 4.6, newBuildTax: 3.16, selling: 3,
    rate: 6, landLtv: 60, buildLtv: 60, loanFee: 1.5, months: 18, remodelMonths: 9,
    salePrice: villaPrice, officetelPrice: villaPrice,
    shopRent: m.shop, upperRent: m.upper, basementRent: m.base, officeRent: m.office, rentLevel: /상업|준주거/.test(zone) ? 100 : 70,
    rentable: 75, vacancy: m.vacancy, officeVacancy: m.officeVacancy, opex: 10, capRate: m.cap,
    adr: m.adr, occupancy: m.occ, hotelMargin: 33, hotelCap: 6, remodelValue: 90,
  };
}

const GUESS = "근거 자료를 찾지 못해 넣은 가정";
export interface Field {
  key: Exclude<keyof Assumptions, "cost">;
  label: string;
  unit: string;
  basis: string;
}
export const FIELDS: { title: string; fields: Field[] }[] = [
  {
    title: "분양·매각",
    fields: [
      { key: "salePrice", label: "빌라 분양가", unit: "만원/전용평", basis: "이 지역 빌라 최근 1년 평균 거래가. 오래된 집도 섞여 있어 새 집은 더 비쌀 수 있음" },
      { key: "officetelPrice", label: "오피스텔 분양가", unit: "만원/전용평", basis: "오피스텔 시세가 아니라 빌라 평균을 그대로 넣은 값. 반드시 확인" },
      { key: "capRate", label: "상가·사무실 환원율", unit: "%", basis: `${GUESS}. 부동산원 소득수익률은 이보다 낮음(서울 1.6%, 경기 2.6%, 인천 2.8%)` },
      { key: "selling", label: "분양·매각 비용", unit: "매출의 %", basis: "분양 경비 2~4% 자료의 중간" },
    ],
  },
  {
    title: "임대",
    fields: [
      { key: "shopRent", label: "1층 상가 월세", unit: "만원/㎡", basis: "부동산원 2026년 3분기 중대형 상가 시도 평균" },
      { key: "upperRent", label: "위층 월세", unit: "1층의 %", basis: "부동산원 층별 임대료 (2·3층 평균)" },
      { key: "basementRent", label: "지하 월세", unit: "1층의 %", basis: "부동산원 층별 임대료" },
      { key: "officeRent", label: "사무실 월세", unit: "만원/㎡", basis: "부동산원 2026년 3분기 오피스 시도 평균" },
      { key: "rentLevel", label: "상권 보정", unit: "%", basis: `평균은 번화가 기준이라 일반주거지역은 70%로 낮춤. ${GUESS}` },
      { key: "vacancy", label: "상가 공실", unit: "%", basis: "부동산원 2026년 3분기 중대형 상가" },
      { key: "officeVacancy", label: "사무실 공실", unit: "%", basis: "부동산원 2026년 3분기 오피스" },
      { key: "rentable", label: "임대 면적 비율", unit: "연면적의 %", basis: GUESS },
      { key: "opex", label: "운영비", unit: "임대료의 %", basis: GUESS },
    ],
  },
  {
    title: "호텔",
    fields: [
      { key: "adr", label: "1박 요금", unit: "만원", basis: "인천·경기는 2023년 2성급 평균(호텔업협회). 서울 2성급은 자료를 찾지 못해 가정" },
      { key: "occupancy", label: "객실 가동률", unit: "%", basis: "인천·경기 2023년 2성급, 서울은 2024년 1·2성급(72~81%) 사이" },
      { key: "hotelMargin", label: "영업이익률", unit: "%", basis: GUESS },
      { key: "hotelCap", label: "호텔 환원율", unit: "%", basis: GUESS },
    ],
  },
  {
    title: "공사·부대비용",
    fields: [
      { key: "basementExtra", label: "지하 할증", unit: "%", basis: "건축사 사무소 공개 자료 30~50%" },
      { key: "towerCost", label: "기계식 주차", unit: "만원/대", basis: "근거 자료를 찾지 못해 넣은 가정" },
      { key: "demolition", label: "철거비", unit: "만원/평", basis: "철근콘크리트 40~80만원. 석면이 있으면 2~5배" },
      { key: "remodelRatio", label: "리모델링 공사비", unit: "신축의 %", basis: "시공사 언급 약 70%, 사례 하나는 59%. 근거가 약함" },
      { key: "design", label: "설계·감리", unit: "공사비의 %", basis: "공공 대가기준 설계 4.9%, 감리 1.2%" },
      { key: "contingency", label: "예비비", unit: "공사비의 %", basis: "건축사 사무소 공개 자료 5~10%" },
      { key: "misc", label: "부담금·명도·보유세", unit: "공사비의 %", basis: GUESS },
    ],
  },
  {
    title: "세금·대출·기간",
    fields: [
      { key: "acquisitionTax", label: "취득세", unit: "%", basis: "토지·상가 4.6%. 주택이 있으면 1~12%로 달라짐" },
      { key: "newBuildTax", label: "신축 취득세", unit: "공사비의 %", basis: "원시취득 3.16% (전용 85㎡ 이하 주택 2.96%)" },
      { key: "rate", label: "대출 금리", unit: "%", basis: "2026년 11월 상호금융 5.0~5.4%에 여유를 둔 값" },
      { key: "landLtv", label: "토지 대출", unit: "땅값의 %", basis: "블로그 자료 40~80%의 중간. 근거가 약함" },
      { key: "buildLtv", label: "공사비 대출", unit: "공사비의 %", basis: GUESS },
      { key: "loanFee", label: "대출 수수료", unit: "%", basis: GUESS },
      { key: "months", label: "신축 기간", unit: "개월", basis: GUESS },
      { key: "remodelMonths", label: "리모델링 기간", unit: "개월", basis: GUESS },
      { key: "remodelValue", label: "리모델링 후 가치", unit: "새 건물의 %", basis: GUESS },
    ],
  },
];

export interface Line {
  label: string;
  amount: number;
  note?: string;
}
export interface ProForma {
  revenue: number;
  revenueLines: Line[];
  costLines: Line[];
  cost: number;
  profit: number;
  /** 이익 ÷ 매출 % */
  margin: number;
  equity: number;
  /** 이익 ÷ 자기자본 % (사업 기간 전체) */
  roe: number;
  /** 연 순수익 ÷ 총사업비 % (임대 용도만) */
  yieldOnCost: number | null;
  grade: "good" | "fair" | "weak";
}

export const GRADE_LABEL = { good: "양호", fair: "경계", weak: "부족" } as const;
export const gradeOf = (margin: number): ProForma["grade"] => (margin >= 15 ? "good" : margin >= 10 ? "fair" : "weak");

const py = (m2: number) => m2 / SQM_PER_PYEONG;

/** 연 순수익(만원): 층마다 다른 월세, 공실과 운영비 차감. */
function noi(floors: { level: number; area: number; office?: boolean }[], a: Assumptions): number {
  return floors.reduce((sum, f) => {
    const shop = a.shopRent * (f.level === 1 ? 1 : (f.level < 0 ? a.basementRent : a.upperRent) / 100);
    // 사무실 지하는 상가 지하처럼 낮춰 잡는다.
    const rent = f.office && f.level > 0 ? a.officeRent : f.office ? (a.officeRent * a.basementRent) / 100 : shop;
    const vacancy = f.office ? a.officeVacancy : a.vacancy;
    return sum + ((f.area * a.rentable) / 100) * rent * (a.rentLevel / 100) * 12 * (1 - vacancy / 100) * (1 - a.opex / 100);
  }, 0);
}

interface Plan {
  revenueLines: Line[];
  noi: number;
  construction: Line[];
  landPrice: number;
  months: number;
  /** 철거비 */
  demolition: number;
  newBuildTaxBase: number;
}

function settle(p: Plan, a: Assumptions): ProForma {
  const revenue = p.revenueLines.reduce((s, l) => s + l.amount, 0);
  const build = p.construction.reduce((s, l) => s + l.amount, 0);
  const landLoan = (p.landPrice * a.landLtv) / 100;
  const buildLoan = (build * a.buildLtv) / 100;
  // 토지 대출은 전 기간, 공사비 대출은 나눠 빌리므로 평균 절반.
  const interest = ((landLoan + buildLoan / 2) * a.rate * p.months) / 1200;
  const costLines: Line[] = [
    { label: "땅값(매입가)", amount: p.landPrice },
    { label: "취득세", amount: (p.landPrice * a.acquisitionTax) / 100 },
    ...(p.demolition ? [{ label: "철거비", amount: p.demolition }] : []),
    ...p.construction,
    { label: "설계·감리", amount: (build * a.design) / 100 },
    { label: "예비비", amount: (build * a.contingency) / 100 },
    { label: "부담금·명도·보유세", amount: (build * a.misc) / 100 },
    ...(p.newBuildTaxBase ? [{ label: "신축 취득세", amount: (p.newBuildTaxBase * a.newBuildTax) / 100 }] : []),
    { label: "대출 이자", amount: interest },
    { label: "대출 수수료", amount: ((landLoan + buildLoan) * a.loanFee) / 100 },
    { label: "분양·매각 비용", amount: (revenue * a.selling) / 100 },
  ];
  const cost = costLines.reduce((s, l) => s + l.amount, 0);
  const profit = revenue - cost;
  const equity = cost - landLoan - buildLoan;
  const margin = revenue ? (profit / revenue) * 100 : -100;
  return {
    revenue, revenueLines: p.revenueLines, costLines, cost, profit, margin, equity, roe: equity > 0 ? (profit / equity) * 100 : 0,
    yieldOnCost: p.noi ? (p.noi / cost) * 100 : null, grade: gradeOf(margin),
  };
}

/** 매출: 집·오피스텔은 분양, 상가·사무실·호텔은 순수익 ÷ 환원율로 매각. 분양가가 없으면 null. */
function revenueOf(use: UseKey, m: Pick<Mass, "floors" | "units" | "unitArea">, a: Assumptions): { lines: Line[]; noi: number } | null {
  const lines: Line[] = [];
  let income = 0;
  const shops = m.floors.filter((f) => f.kind === "retail" || f.kind === "office").map((f) => ({ level: f.level, area: f.area, office: f.kind === "office" }));
  const homes = use === "multi" || use === "mixed" || use === "officetel";
  if (homes) {
    const price = use === "officetel" ? a.officetelPrice : a.salePrice;
    if (!price) return null;
    lines.push({ label: use === "officetel" ? "오피스텔 분양" : "주택 분양", amount: m.units * py(m.unitArea ?? 0) * price, note: `${m.units}${use === "officetel" ? "실" : "세대"} × 전용 ${m.unitArea}㎡ × ${Math.round(price).toLocaleString("ko-KR")}만원/평` });
  }
  if (use === "hotel") {
    const sales = m.units * a.adr * 365 * (a.occupancy / 100);
    const n = (sales * a.hotelMargin) / 100;
    income += n;
    lines.push({ label: "호텔 매각 가치", amount: n / (a.hotelCap / 100), note: `객실 ${m.units}개, 연 영업이익 ÷ ${a.hotelCap}%` });
  } else if (shops.length) {
    const n = noi(shops, a);
    if (!homes) income += n;
    lines.push({ label: use === "office" ? "사무실 매각 가치" : "상가 매각 가치", amount: n / (a.capRate / 100), note: `연 순수익 ÷ ${a.capRate}%` });
  }
  return { lines, noi: income };
}

/** 헐어야 할 기존 건물 연면적 ㎡ */
export function newBuild(m: Mass, landPrice: number, demolishArea: number, a: Assumptions): ProForma | null {
  const r = revenueOf(m.use, m, a);
  if (!r) return null;
  const unit = a.cost[m.use];
  const construction: Line[] = [{ label: "공사비(지상)", amount: py(m.buildGfa - m.basementGfa) * unit, note: `${Math.round(m.buildGfa - m.basementGfa)}㎡ × ${unit}만원/평` }];
  if (m.basementGfa) construction.push({ label: "공사비(지하)", amount: py(m.basementGfa) * unit * (1 + a.basementExtra / 100), note: `${m.basementGfa}㎡` });
  if (m.towerCars) construction.push({ label: "기계식 주차탑", amount: m.towerCars * a.towerCost, note: `${m.towerCars}대` });
  return settle({ revenueLines: r.lines, noi: r.noi, construction, landPrice, months: a.months, demolition: py(demolishArea) * a.demolition, newBuildTaxBase: construction.reduce((s, l) => s + l.amount, 0) }, a);
}

/** 이익률이 target% 가 되는 땅값: 이보다 비싸게 사면 기준에 못 미친다. 0원이어도 안 되면 0. */
export function maxLandPrice(calc: (landPrice: number) => ProForma | null, target: number): number {
  let lo = 0;
  let hi = 10_000_000;
  const okAt = (x: number) => (calc(x)?.margin ?? -100) >= target;
  if (!okAt(0)) return 0;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (okAt(mid)) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo / 100) * 100;
}

/** 이익이 0이 되는 분양가 (만원/전용평). 분양하는 용도만. */
export function breakEvenPrice(m: Mass, pf: ProForma, a: Assumptions): number | null {
  const price = m.use === "officetel" ? a.officetelPrice : a.salePrice;
  if (!m.unitArea || !m.units || !price) return null;
  return Math.round(price - pf.profit / (m.units * py(m.unitArea) * (1 - a.selling / 100)));
}

export interface UseResult {
  use: UseKey;
  permission: ReturnType<typeof permission>;
  mass: Mass | null;
  pf: ProForma | null;
}

/** 모든 용도의 규모와 수지. 이익이 큰 순서, 지을 수 없는 용도는 뒤로. */
export function compareUses(input: MassInput, landPrice: number, demolishArea: number, a: Assumptions): UseResult[] {
  return USE_KEYS.map((use) => {
    // 1층 주차와 기계식 주차탑 가운데 이익이 큰 안. 수지를 못 내면 더 크게 짓는 안.
    const plans = [massing(use, input), use === "multi" || use === "mixed" ? null : massing(use, { ...input, tower: true })]
      .filter((m) => m !== null)
      .map((mass) => ({ mass, pf: landPrice > 0 ? newBuild(mass, landPrice, demolishArea, a) : null }))
      .sort((x, y) => (x.pf && y.pf ? y.pf.profit - x.pf.profit : y.mass.farGfa - x.mass.farGfa));
    return { use, permission: permission(use, input.zone, input.city, input.roadWidth), mass: plans[0]?.mass ?? null, pf: plans[0]?.pf ?? null };
  }).sort((x, y) => (y.pf?.profit ?? (y.mass ? -1e12 : -1e13)) - (x.pf?.profit ?? (x.mass ? -1e12 : -1e13)));
}

/** 추천: 조건 없이 허용되는 용도 가운데 이익이 가장 큰 것. */
export const bestUse = (rows: UseResult[]) => rows.find((r) => r.pf && r.permission.status === "ok") ?? null;

// ── 기존 건물 ──────────────────────────────────────────────────
export interface Existing {
  /** 연면적 ㎡ (지하 포함) */
  totalArea: number;
  /** 용적률 % (모르면 null) */
  far: number | null;
  bcr: number | null;
  floorsUp: number;
  approvedOn: string | null;
  home: boolean;
}

export interface FarReview {
  current: number;
  limit: number;
  /** 한시 상향을 뺀 원래 한도 */
  limitBase: number;
  /** 더 지을 수 있는 면적 ㎡ (음수 = 다시 지으면 줄어드는 면적) */
  room: number;
  age: number | null;
  notes: string[];
}

export function reviewFar(e: Existing, zone: string, city: City, landArea: number, useTemp: boolean, today: string): FarReview | null {
  const rule = zoneRule(zone, city);
  if (!rule || e.far == null) return null;
  const limit = useTemp ? (rule.farTemp ?? rule.far) : rule.far;
  const room = Math.round((landArea * (limit - e.far)) / 100);
  const age = e.approvedOn ? Math.floor((Date.parse(today) - Date.parse(e.approvedOn)) / 86_400_000 / 365.25) : null;
  const notes: string[] = [];
  if (room > 0) notes.push(`지금 용적률 ${e.far}%는 한도 ${limit}%보다 낮습니다. 신축이나 증축으로 지상 면적을 최대 ${room.toLocaleString("ko-KR")}㎡ 늘릴 여지가 있습니다.`);
  else if (room < 0) notes.push(`지금 용적률 ${e.far}%가 한도 ${limit}%를 넘습니다. 헐고 다시 지으면 지상 면적이 약 ${(-room).toLocaleString("ko-KR")}㎡ 줄어듭니다. 고쳐 쓰는 쪽이 면적에서 유리합니다.`);
  if (e.bcr != null && e.bcr > rule.bcr) notes.push(`건폐율도 ${e.bcr}%로 한도 ${rule.bcr}%를 넘습니다. 신축하면 바닥 면적이 줄어듭니다.`);
  if (rule.farTemp && useTemp) notes.push(`서울시 한시 상향(${rule.far}% → ${rule.farTemp}%)을 적용했습니다. 2028-05-18까지 허가를 신청하는 신축과 증축만 해당하고, 증축 없는 리모델링은 해당하지 않습니다.`);
  if (age != null && age >= 15) notes.push(`사용승인 후 ${age}년이 지나, 리모델링할 때 건폐율·용적률·높이 완화를 신청할 수 있습니다. 공동주택이 아니면 증축은 연면적의 20%까지(활성화구역 30%)이고 건축위원회 심의를 통과해야 하므로 계산에는 넣지 않았습니다. 정북일조와 주차는 완화되지 않습니다.`);
  else if (age != null) notes.push(`사용승인 후 ${age}년으로, 리모델링 완화 기준인 15년이 아직 안 됐습니다.`);
  else notes.push("사용승인일을 모릅니다. 15년이 지났으면 리모델링 완화 심의를 신청할 수 있습니다.");
  return { current: e.far, limit, limitBase: rule.far, room, age, notes };
}

export interface RemodelOption {
  key: "keep" | "extend";
  label: string;
  use: UseKey;
  /** 증축 면적 */
  added: number;
  pf: ProForma;
}

/**
 * 리모델링 수지. 상가로 고쳐 쓰는 안(허용될 때)과, 용적률이 남으면 증축까지 하는 안.
 * 업무시설 등 다른 용도의 건물도 고친 뒤에는 상가 임대료로 본다.
 */
export function remodel(e: Existing, input: MassInput, landPrice: number, room: number, a: Assumptions): RemodelOption[] {
  if (e.totalArea <= 0 || landPrice <= 0 || permission("retail", input.zone, input.city, input.roadWidth).status === "no") return [];
  const up = Math.max(1, e.floorsUp || Math.round(e.totalArea / Math.max(1, (input.landArea * 60) / 100)));
  const above = e.far != null ? Math.min(e.totalArea, (e.far * input.landArea) / 100) : e.totalArea;
  const floors: Mass["floors"] = Array.from({ length: up }, (_, i) => ({ level: i + 1, area: above / up, kind: "retail" as const }));
  if (e.totalArea - above > 5) floors.push({ level: -1, area: e.totalArea - above, kind: "retail" });
  const option = (key: RemodelOption["key"], added: number): RemodelOption => {
    const all = added ? [...floors, { level: up + 1, area: added, kind: "retail" as const }] : floors;
    const r = revenueOf("retail", { floors: all, units: 0, unitArea: null }, a)!;
    const k = a.remodelValue / 100;
    const construction: Line[] = [{ label: "리모델링 공사비", amount: (py(e.totalArea) * a.cost.retail * a.remodelRatio) / 100, note: `${Math.round(e.totalArea)}㎡` }];
    if (added) construction.push({ label: "증축 공사비", amount: py(added) * a.cost.retail, note: `${Math.round(added)}㎡` });
    return {
      key, use: "retail", added, label: added ? "증축 리모델링" : "그대로 리모델링",
      pf: settle({ revenueLines: r.lines.map((l) => ({ ...l, amount: l.amount * k })), noi: r.noi, construction, landPrice, months: a.remodelMonths, demolition: 0, newBuildTaxBase: added ? py(added) * a.cost.retail : 0 }, a),
    };
  };
  // 증축은 기존 연면적의 절반까지만: 그 이상은 구조 보강과 주차 때문에 신축에 가깝다.
  const added = Math.min(Math.max(0, room), e.totalArea * 0.5);
  return added >= 30 ? [option("keep", 0), option("extend", added)] : [option("keep", 0)];
}
