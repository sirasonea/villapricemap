import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { bubbleFromRegion, markerFromBuilding, showableRegion, TILE_LEN } from "@/lib/data/summaries";
import type { BuildingMarker } from "@/lib/data/types";
import { adminDb } from "@/lib/firebase/admin";
import type { RegionLevel } from "@/lib/regions";
import { pool, writeChanged } from "./write";

const sortMarkers = (m: BuildingMarker[]) => m.sort((a, b) => a.id.localeCompare(b.id));

/** Recompute tiles/{hash} for the given tiles from the buildings stored in them. Returns tiles written. */
export async function rebuildTiles(tiles: Iterable<string>, db: Firestore = adminDb()): Promise<number> {
  const docs = new Map<string, FirebaseFirestore.DocumentData>();
  await pool([...new Set(tiles)], 5, async (tile) => {
    const snap = await db.collection("buildings").orderBy("geohash").startAt(tile).endAt(`${tile}\uf8ff`).get();
    const markers = snap.docs.map((d) => markerFromBuilding(d.id, d.data())).filter((m) => m !== null);
    docs.set(`tiles/${tile}`, { markers: sortMarkers(markers) });
  });
  const writer = db.bulkWriter();
  const written = await writeChanged(db, writer, docs);
  await writer.close();
  return written.size;
}

/** Rebuild every tile from one full read of the buildings collection (first setup / repair). */
export async function rebuildAllTiles(db: Firestore = adminDb()): Promise<{ buildings: number; tiles: number; written: number }> {
  const snap = await db.collection("buildings").get();
  const byTile = new Map<string, BuildingMarker[]>();
  for (const d of snap.docs) {
    const hash = d.data().geohash as string | null;
    if (!hash) continue;
    const tile = hash.slice(0, TILE_LEN);
    const m = markerFromBuilding(d.id, d.data());
    if (!byTile.has(tile)) byTile.set(tile, []);
    if (m) byTile.get(tile)!.push(m);
  }
  const docs = new Map([...byTile].map(([t, m]) => [`tiles/${t}`, { markers: sortMarkers(m) }]));
  const writer = db.bulkWriter();
  const written = await writeChanged(db, writer, docs);
  await writer.close();
  return { buildings: snap.size, tiles: byTile.size, written: written.size };
}

/** Rebuild region_index/{level} (all bubbles of a level in one document). Returns docs written. */
export async function rebuildRegionIndex(db: Firestore = adminDb()): Promise<number> {
  const levels: RegionLevel[] = ["sido", "sigungu", "dong"];
  const docs = new Map<string, FirebaseFirestore.DocumentData>();
  for (const level of levels) {
    const snap = await db.collection("regions").where("level", "==", level).get();
    const regions = snap.docs
      .map((d) => bubbleFromRegion(d.id, d.data()))
      .filter(showableRegion)
      .sort((a, b) => a.code.localeCompare(b.code));
    docs.set(`region_index/${level}`, { regions });
  }
  const writer = db.bulkWriter();
  const written = await writeChanged(db, writer, docs);
  await writer.close();
  return written.size;
}
