import "server-only";
import { readFile } from "node:fs/promises";
import { cacheLife } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import { monthRange } from "@/lib/ingest/months";
import { bubbleFromRegion, markerFromBuilding, showableRegion } from "./summaries";
import type {
  BuildingDetail,
  BuildingMarker,
  DevSnapshot,
  RegionBubble,
  RegionLevel,
  RegionMonthStat,
  RegionTrend,
  TradeRow,
} from "./types";

/*
 * Building data for the map. Reads Firestore, or a local JSON snapshot when DEV_DATA_FILE is
 * set in development (saves the Firestore free-tier read quota while working on the UI).
 * Results are cached for an hour: the data changes at most once a day.
 */

export const devFile = () => (process.env.NODE_ENV !== "production" ? process.env.DEV_DATA_FILE : undefined);

let snapshot: Promise<DevSnapshot> | undefined;
export const loadSnapshot = (file: string) =>
  (snapshot ??= readFile(file, "utf-8").then((s) => JSON.parse(s) as DevSnapshot));

const toTradeRow = (t: Record<string, unknown>): TradeRow => ({
  txId: t.txId as string,
  dealDate: t.dealDate as string,
  price: t.price as number,
  area: t.area as number,
  landArea: (t.landArea as number | null) ?? null,
  floor: (t.floor as number | null) ?? null,
  pricePerPyeong: t.pricePerPyeong as number,
  dealingGbn: (t.dealingGbn as string) ?? "",
  cancelled: Boolean(t.cancelled),
  cancelDate: (t.cancelDate as string | null) ?? null,
});

/** Buildings with at least one active trade inside one geohash tile. */
export async function getTileBuildings(tile: string): Promise<BuildingMarker[]> {
  "use cache";
  cacheLife("hours");

  const file = devFile();
  if (file) {
    const snap = await loadSnapshot(file);
    return snap.buildings
      .filter((b) => b.geohash.startsWith(tile) && b.txCount > 0 && b.latest)
      .map((b) => ({ id: b.id, lat: b.lat, lng: b.lng, name: b.name, txCount: b.txCount, latest: b.latest! }));
  }

  // One read: the tile summary written by the ingest pipeline (src/lib/ingest/summaries.ts).
  const db = adminDb();
  const summary = await db.collection("tiles").doc(tile).get();
  if (summary.exists) return (summary.data()!.markers as BuildingMarker[]) ?? [];
  // No summary yet (tile never rebuilt): fall back to the buildings query. Empty tiles land here
  // too, which costs one read for an empty result.
  const snap = await db.collection("buildings").orderBy("geohash").startAt(tile).endAt(`${tile}\uf8ff`).get();
  return snap.docs.map((d) => markerFromBuilding(d.id, d.data())).filter((m) => m !== null);
}

/** One building with all its trades, newest first. */
export async function getBuildingDetail(id: string): Promise<BuildingDetail | null> {
  "use cache";
  cacheLife("hours");

  const byDateDesc = (a: TradeRow, b: TradeRow) => (a.dealDate < b.dealDate ? 1 : a.dealDate > b.dealDate ? -1 : 0);

  const file = devFile();
  if (file) {
    const snap = await loadSnapshot(file);
    const b = snap.buildings.find((x) => x.id === id);
    if (!b) return null;
    const trades = snap.trades.filter((t) => t.buildingId === id).map((t) => toTradeRow(t as never));
    return {
      id,
      name: b.name,
      addressName: b.addressName,
      umdNm: b.umdNm,
      jibun: b.jibun,
      buildYear: b.buildYear,
      houseType: b.houseType,
      trades: trades.sort(byDateDesc),
    };
  }

  const db = adminDb();
  const [doc, txs] = await Promise.all([
    db.collection("buildings").doc(id).get(),
    db.collection("transactions").where("buildingId", "==", id).get(),
  ]);
  if (!doc.exists) return null;
  const b = doc.data()!;
  return {
    id,
    name: b.name,
    addressName: b.addressName ?? null,
    umdNm: b.umdNm,
    jibun: b.jibun,
    buildYear: b.buildYear ?? null,
    houseType: b.houseType ?? "",
    trades: txs.docs.map((d) => toTradeRow(d.data())).sort(byDateDesc),
  };
}

/** All regions of one level with their 1-year summary (few hundred at most, so fetched whole). */
export async function getRegions(level: RegionLevel): Promise<RegionBubble[]> {
  "use cache";
  cacheLife("hours");

  const file = devFile();
  if (file) {
    const snap = await loadSnapshot(file);
    return (snap.regions ?? []).filter((r) => r.level === level && r.count > 0);
  }

  // One read: the index written at the end of each sync run; fall back to querying regions.
  const db = adminDb();
  const index = await db.collection("region_index").doc(level).get();
  if (index.exists) return (index.data()!.regions as RegionBubble[]) ?? [];
  const snap = await db.collection("regions").where("level", "==", level).get();
  return snap.docs.map((d) => bubbleFromRegion(d.id, d.data())).filter(showableRegion);
}

/** Monthly stats of one region, from its first stored month to the summary's last month. */
export async function getRegionTrend(code: string): Promise<RegionTrend | null> {
  "use cache";
  cacheLife("hours");

  let region: RegionBubble | undefined;
  let rows: RegionMonthStat[];
  const file = devFile();
  if (file) {
    const snap = await loadSnapshot(file);
    region = snap.regions.find((r) => r.code === code);
    rows = snap.stats.filter((s) => s.regionCode === code);
  } else {
    const db = adminDb();
    const [doc, stats] = await Promise.all([
      db.collection("regions").doc(code).get(),
      db.collection("region_stats").where("regionCode", "==", code).orderBy("ym").get(),
    ]);
    region = doc.exists ? bubbleFromRegion(code, doc.data()!) : undefined;
    rows = stats.docs.map((d) => d.data() as RegionMonthStat);
  }
  if (!region) return null;

  const byYm = new Map(rows.map((r) => [r.ym, r]));
  const first = rows.reduce((m, r) => (r.ym < m ? r.ym : m), region.toYm);
  const months = monthRange(first, region.toYm).map((ym) => {
    const r = byYm.get(ym);
    return {
      ym,
      count: r?.count ?? 0,
      avgPricePerPyeong: r?.avgPricePerPyeong ?? null,
      medianPricePerPyeong: r?.medianPricePerPyeong ?? null,
      trimmedSum: r?.trimmedSum ?? 0,
      trimmedCount: r?.trimmedCount ?? 0,
    };
  });
  return { region, months };
}
