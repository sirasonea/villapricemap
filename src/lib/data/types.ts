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
}
