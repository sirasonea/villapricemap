/*
 * 경매 물건 (옥션원에서 수집). Shared by server and client: no server-only imports.
 * Prices in 만원, areas in ㎡, dates YYYY-MM-DD.
 */

export type AuctionKind = "villa" | "rebuild";

export const AUCTION_KINDS: AuctionKind[] = ["villa", "rebuild"];

export const AUCTION_KIND_LABEL: Record<AuctionKind, string> = {
  villa: "빌라 (다세대·다가구)",
  rebuild: "신축용 부지 (대지 50평↑)",
};

/** Minimum land area for the rebuild search: 50평. */
export const REBUILD_MIN_LAND_M2 = 165.3;

/** One item as collected from the 옥션원 result list (before geocoding). */
export interface RawAuctionItem {
  /** 옥션원 product id (from the detail link), unique per 물건. */
  productId: string;
  court: string;
  /** e.g. "2025타경12345" */
  caseNo: string;
  /** 물건번호, "1" when the case has a single item. */
  itemNo: string;
  /** 물건종류 as 옥션원 shows it: 다세대(빌라), 다가구(원룸등), 주택, 근린주택, 근린시설 … */
  usage: string;
  address: string;
  buildingArea: number | null;
  landArea: number | null;
  appraisal: number | null;
  minPrice: number | null;
  /** 진행상태: 신건, 유찰 2회, 진행, 변경 … */
  status: string;
  failCount: number;
  /** 다음 매각기일 */
  saleDate: string | null;
  /** Extra remarks shown in the list (특수조건 등). */
  note: string;
}

export interface AuctionItem extends RawAuctionItem {
  id: string;
  kind: AuctionKind;
  lat: number | null;
  lng: number | null;
  /** Detail page on 옥션원. */
  url: string;
  /** 권리분석 결과 (상세 수집 후 채워짐) */
  risk?: RiskLevel;
  /** 토지 정보 (신축부지, 토지이용계획 수집 후 채워짐) */
  land?: AuctionLand;
}

/** One parcel of the item's land, from the 토지이용계획 column. */
export interface LandParcel {
  jibun: string;
  /** 지목: 대, 전, 답, 잡 … */
  jimok: string | null;
  area: number | null;
  /** 용도지역 (제2종일반주거지역 …) */
  zone: string | null;
  /** 지역·지구 전체 목록 */
  uses: string;
  /** 개별공시지가 원/㎡ */
  price: number | null;
}

export interface AuctionLand {
  parcels: LandParcel[];
  /** Zone of the largest parcel. */
  zone: string | null;
  /** Widest adjoining road (m), from 감정평가 위치 description. */
  roadWidth: number | null;
  blindLot: boolean;
}

export interface AuctionList {
  kind: AuctionKind;
  /** When the list was collected (ISO). */
  collectedAt: string | null;
  items: AuctionItem[];
}

export const auctionUrl = (productId: string) =>
  `https://www.auction1.co.kr/auction/ca_view.php?product_id=${encodeURIComponent(productId)}`;

/** 최저가 비율 (%), e.g. 64 for 64%. */
export const minRate = (a: Pick<RawAuctionItem, "appraisal" | "minPrice">) =>
  a.appraisal && a.minPrice ? Math.round((a.minPrice / a.appraisal) * 100) : null;

/* ---------- 상세: 등기부·임차인·권리분석 (auction_details/{productId}) ---------- */

export interface AuctionTenant {
  name: string;
  part: string;
  moveIn: string | null;
  fixedDate: string | null;
  claimDate: string | null;
  /** 만원 */
  deposit: number | null;
  rent: number | null;
  /** 대항력: 있음 / 없음 / 미상 / "" */
  opposable: string;
  expected: string;
  etc: string;
}

export type RightStatus = "소멸" | "인수" | "-";

export interface RegistryEntry {
  no: string;
  date: string;
  type: string;
  holder: string;
  amount: string;
  note: string;
  status: RightStatus;
  isMalso: boolean;
}

export interface Registry {
  /** 건물등기부, 토지등기부, 등기부현황(집합건물) … */
  title: string;
  totalClaims: string | null;
  entries: RegistryEntry[];
}

export type RiskLevel = "safe" | "caution" | "danger";

export interface RightsAnalysis {
  level: RiskLevel;
  malso: { date: string | null; type: string | null; holder: string | null };
  /** 매수인이 인수하는 등기상 권리 */
  assumedRights: string[];
  /** 대항력 있는 임차인 (전액 또는 일부 인수 가능) */
  tenantRisks: string[];
  /** 전액 인수가 예상되는 보증금 합계 (만원), 일부 인수 가능분은 포함하지 않음 */
  assumeDeposit: number;
  flags: string[];
  summary: string[];
}

export interface AuctionDetail {
  productId: string;
  collectedAt: string;
  caseInfo: Record<string, string>;
  malsoDate: string | null;
  baedangEnd: string | null;
  tenants: AuctionTenant[];
  tenantNote: string;
  registries: Registry[];
  /** 매각물건명세서상 주의사항 (인수 권리, 특별매각조건 등) */
  caution: string;
  /** 참고사항: 감정평가서·현황조사서·건축물대장 요약 */
  notes: string;
  banner: string;
  analysis: RightsAnalysis;
}

export const RISK_LABEL: Record<RiskLevel, string> = { safe: "권리상 큰 문제 없음", caution: "주의 필요", danger: "인수 위험 있음" };
