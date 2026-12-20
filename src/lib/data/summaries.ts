import type { BuildingMarker, RegionBubble, RegionLevel } from "./types";

/*
 * Pre-built summary documents so the map reads one document per request instead of hundreds:
 *   tiles/{geohash6}        { markers: BuildingMarker[] }   written by the ingest pipeline
 *   region_index/{level}    { regions: RegionBubble[] }     written at the end of each sync run
 * Shared by the writers (src/lib/ingest) and the readers (src/lib/data/map.ts).
 */

export const TILE_LEN = 6;

/** buildings/{id} document → map marker, or null if it has nothing to show. */
export function markerFromBuilding(id: string, b: FirebaseFirestore.DocumentData): BuildingMarker | null {
  const l = b.latestTx;
  if (!(b.txCount > 0) || !l || b.lat == null || b.lng == null) return null;
  return {
    id,
    lat: b.lat,
    lng: b.lng,
    name: b.name ?? "",
    txCount: b.txCount,
    latest: {
      dealDate: l.dealDate,
      price: l.price,
      area: l.area,
      floor: l.floor ?? null,
      pricePerPyeong: l.pricePerPyeong,
    },
  };
}

/** regions/{code} document → bubble (center + 1-year summary). */
export function bubbleFromRegion(code: string, r: FirebaseFirestore.DocumentData): RegionBubble {
  return {
    code,
    level: r.level as RegionLevel,
    name: r.name as string,
    parentCode: (r.parentCode as string | null) ?? null,
    lat: r.centerLat as number,
    lng: r.centerLng as number,
    count: (r.summary1y?.count as number) ?? 0,
    avgPricePerPyeong: (r.summary1y?.avgPricePerPyeong as number | null) ?? null,
    fromYm: (r.summary1y?.fromYm as string) ?? "",
    toYm: (r.summary1y?.toYm as string) ?? "",
  };
}

export const showableRegion = (r: RegionBubble) => r.lat != null && r.count > 0;
