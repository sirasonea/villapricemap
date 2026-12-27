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
