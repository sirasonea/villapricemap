import { geohashForLocation } from "geofire-common";

/** Building markers are fetched per geohash tile of this precision (~1.2 km × 0.6 km). */
export const TILE_PRECISION = 6;
const CELL_LAT = 180 / 2 ** 15; // precision 6 = 30 bits → 15 lat bits
const CELL_LNG = 360 / 2 ** 15; // 15 lng bits
export const MAX_TILES = 80;

export const TILE_RE = /^[0-9bcdefghjkmnpqrstuvwxyz]{6}$/;

export interface Bounds {
  swLat: number;
  swLng: number;
  neLat: number;
  neLng: number;
}

/** Geohash tiles covering the bounds, walking the aligned geohash grid. Empty if more than MAX_TILES. */
export function tilesForBounds(b: Bounds): string[] {
  const tiles = new Set<string>();
  const lat0 = Math.floor((b.swLat + 90) / CELL_LAT) * CELL_LAT - 90 + CELL_LAT / 2;
  const lng0 = Math.floor((b.swLng + 180) / CELL_LNG) * CELL_LNG - 180 + CELL_LNG / 2;
  const rows = Math.ceil((b.neLat - lat0) / CELL_LAT) + 1;
  const cols = Math.ceil((b.neLng - lng0) / CELL_LNG) + 1;
  if (rows * cols > MAX_TILES) return [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      tiles.add(geohashForLocation([lat0 + r * CELL_LAT, lng0 + c * CELL_LNG], TILE_PRECISION));
    }
  }
  return [...tiles];
}
