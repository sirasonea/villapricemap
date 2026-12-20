import type { RegionLevel } from "@/lib/regions";

export type { RegionLevel };

/** Shapes returned by the map APIs (plain JSON, prices in 만원). */

export interface LatestTrade {
  dealDate: string;
  price: number;
  area: number;
  floor: number | null;
  pricePerPyeong: number;
}

export interface BuildingMarker {
  id: string;
  lat: number;
  lng: number;
  name: string;
  txCount: number;
  latest: LatestTrade;
}

export interface TradeRow {
  txId: string;
  dealDate: string;
  price: number;
  area: number;
  landArea: number | null;
  floor: number | null;
  pricePerPyeong: number;
  dealingGbn: string;
  cancelled: boolean;
  cancelDate: string | null;
}

export interface BuildingDetail {
  id: string;
  name: string;
  addressName: string | null;
  umdNm: string;
  jibun: string;
  buildYear: number | null;
  houseType: string;
  trades: TradeRow[]; // newest first, cancelled included (flagged)
}


/** One region bubble: center and the pre-computed 1-year summary (평당가 in 만원/평). */
export interface RegionBubble {
  code: string;
  level: RegionLevel;
  name: string;
  parentCode: string | null;
  lat: number;
  lng: number;
  count: number;
  avgPricePerPyeong: number | null;
  fromYm: string;
  toYm: string;
}

/** Monthly stats row (region_stats). */
export interface RegionMonthStat {
  regionCode: string;
  ym: string;
  count: number;
  avgPricePerPyeong: number | null;
  medianPricePerPyeong: number | null;
  trimmedSum: number;
  trimmedCount: number;
}

/** A region with its monthly stats, oldest first (months without trades are filled with count 0). */
export interface RegionTrend {
  region: RegionBubble;
  months: Omit<RegionMonthStat, "regionCode">[];
}

/** Local snapshot used in development instead of Firestore (see scripts/dev-snapshot.mts). */
export interface DevSnapshot {
  createdAt: string;
  buildings: (Omit<BuildingDetail, "trades"> & {
    lat: number;
    lng: number;
    geohash: string;
    txCount: number;
    latest: LatestTrade | null;
  })[];
  trades: (TradeRow & { buildingId: string })[];
  regions: RegionBubble[];
  stats: RegionMonthStat[];
}
