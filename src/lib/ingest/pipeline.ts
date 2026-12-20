import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { geohashForLocation } from "geofire-common";
import { fetchRhTrades } from "@/lib/datagokr";
import { adminDb } from "@/lib/firebase/admin";
import { searchAddress, type KakaoAddressDoc } from "@/lib/kakao";
import { SIDO_NAMES, sidoRegionCode, sigunguRegionCode, type RegionLevel } from "@/lib/regions";
import { normalizeItem, type Trade } from "./normalize";
import { computeStats } from "./stats";

/*
 * Firestore collections written here (PRD 4.3):
 *   transactions/{txId}        one trade
 *   buildings/{buildingId}     one 지번 address, with coordinates and latest trade
 *   regions/{regionCode}       시도 / 시군구 / 법정동, with center and 1-year summary
 *   region_stats/{code}_{ym}   monthly count and 평당가 per region
 * Region codes are 10 digits: 시도 XX00000000, 시군구 XXXXX00000, 법정동 = Kakao b_code.
 */

export interface IngestOptions {
  sggCd: string; // 5자리 시군구 코드
  months: string[]; // YYYYMM, each fetched in full
  log?: (msg: string) => void;
}

export interface IngestResult {
  trades: number;
  cancelled: number;
  buildings: number;
  geocoded: number;
  geocodeFailed: string[];
  statsDocs: number;
  regions: number;
}

const PAGE_SIZE = 1000;

/** Run fn over items with at most `limit` in flight. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/** Stable JSON of a document without bookkeeping fields, for change detection. */
function fingerprint(data: FirebaseFirestore.DocumentData | undefined): string {
  if (!data) return "";
  const norm = (v: unknown): unknown => {
    if (v === undefined) return null;
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === "object" && v.constructor === Object) {
      return Object.fromEntries(
        Object.keys(v as object)
          .filter((k) => k !== "updatedAt")
          .sort()
          .map((k) => [k, norm((v as Record<string, unknown>)[k])]),
      );
    }
    return v;
  };
  return JSON.stringify(norm(data));
}

/**
 * Write only documents whose content differs from what is stored (keeps daily re-runs
 * within the Firestore free-tier write quota). Returns the paths that were written.
 */
async function writeChanged(
  db: Firestore,
  writer: FirebaseFirestore.BulkWriter,
  docs: Map<string, FirebaseFirestore.DocumentData>, // path -> data (without updatedAt)
): Promise<Set<string>> {
  const paths = [...docs.keys()];
  const written = new Set<string>();
  for (let i = 0; i < paths.length; i += 300) {
    const chunk = paths.slice(i, i + 300);
    const snaps = await db.getAll(...chunk.map((p) => db.doc(p)));
    snaps.forEach((snap, j) => {
      const data = docs.get(chunk[j])!;
      if (fingerprint(snap.data()) === fingerprint(data)) return;
      writer.set(snap.ref, { ...data, updatedAt: FieldValue.serverTimestamp() });
      written.add(chunk[j]);
    });
  }
  await writer.flush();
  return written;
}

export async function fetchMonth(sggCd: string, ym: string): Promise<Trade[]> {
  const trades: Trade[] = [];
  for (let page = 1; ; page++) {
    const res = await fetchRhTrades(sggCd, ym, page, PAGE_SIZE);
    if (res.resultCode !== "000" && res.resultCode !== "00") {
      throw new Error(`data.go.kr ${sggCd} ${ym}: ${res.resultCode} ${res.resultMsg}`);
    }
    for (const item of res.items) {
      const t = normalizeItem(item);
      if (t) trades.push(t);
    }
    if (page * PAGE_SIZE >= res.totalCount || res.items.length === 0) break;
  }
  // Identical rows (same unit type sold the same day at the same price, common for new
  // buildings) share a base id; number the repeats so none overwrite each other.
  // Active rows come first so the cancel flag sticks to the same id across runs.
  trades.sort((a, b) => a.txId.localeCompare(b.txId) || Number(a.cancelled) - Number(b.cancelled));
  for (let i = 1, n = 0; i < trades.length; i++) {
    n = trades[i].txId === trades[i - 1].txId.split("-")[0] ? n + 1 : 0;
    if (n > 0) trades[i].txId = `${trades[i].txId}-${n}`;
  }
  return trades;
}

interface DongInfo {
  code: string;
  name: string;
  sigunguName: string;
}

interface BuildingGeo {
  lat: number;
  lng: number;
  addressName: string;
  dongCode: string;
}

/** 지번 주소 → 좌표 + 법정동코드. Only accepts a match inside the same 시군구. */
export async function geocodeBuilding(t: Trade): Promise<{ geo: BuildingGeo; dong: DongInfo } | null> {
  if (!t.jibun) return null;
  const sido = SIDO_NAMES[t.sggCd.slice(0, 2)] ?? "";
  const docs = await searchAddress(`${sido} ${t.umdNm} ${t.jibun}`);
  const doc = docs.find((d) => d.address?.b_code.startsWith(t.sggCd));
  if (!doc?.address) return null;
  return {
    geo: { lat: Number(doc.y), lng: Number(doc.x), addressName: doc.address_name, dongCode: doc.address.b_code },
    dong: {
      code: doc.address.b_code,
      name: doc.address.region_3depth_name,
      sigunguName: doc.address.region_2depth_name,
    },
  };
}

/** Center of a region by name (Kakao returns address_type REGION for 시도/시군구/동 names). */
export async function regionCenter(query: string): Promise<{ lat: number; lng: number } | null> {
  const docs: KakaoAddressDoc[] = await searchAddress(query, 5);
  const doc = docs.find((d) => d.address_type === "REGION") ?? docs[0];
  return doc ? { lat: Number(doc.y), lng: Number(doc.x) } : null;
}

export function ymShift(ym: string, delta: number): string {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(4)) - 1 + delta, 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Last full month, YYYYMM. */
export function lastMonth(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** YYYYMM list from `from` to `to`, inclusive. */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let ym = from; ym <= to; ym = ymShift(ym, 1)) out.push(ym);
  return out;
}

/**
 * Fetch every trade of one 시군구 for the given months and update all collections.
 * Idempotent: re-running the same months overwrites the same documents.
 */
export async function ingestSigungu({ sggCd, months, log = () => {} }: IngestOptions): Promise<IngestResult> {
  const db: Firestore = adminDb();
  const sidoCode = sidoRegionCode(sggCd);
  const sigunguCode = sigunguRegionCode(sggCd);

  // 1. Fetch
  const trades: Trade[] = [];
  for (const ym of months) {
    const monthTrades = await fetchMonth(sggCd, ym);
    trades.push(...monthTrades);
    log(`  ${ym}: ${monthTrades.length}건`);
  }

  // 2. Buildings: load existing, geocode the ones without coordinates
  const byBuilding = new Map<string, Trade>();
  for (const t of trades) {
    const prev = byBuilding.get(t.buildingId);
    if (!prev || t.dealDate > prev.dealDate) byBuilding.set(t.buildingId, t);
  }
  const buildingIds = [...byBuilding.keys()];
  const existing = new Map<string, FirebaseFirestore.DocumentData>();
  for (let i = 0; i < buildingIds.length; i += 300) {
    const refs = buildingIds.slice(i, i + 300).map((id) => db.collection("buildings").doc(id));
    for (const snap of await db.getAll(...refs)) if (snap.exists) existing.set(snap.id, snap.data()!);
  }

  const geoById = new Map<string, BuildingGeo>();
  const dongs = new Map<string, DongInfo>();
  const dongCodeByName = new Map<string, string>();
  for (const [id, b] of existing) {
    if (b.lat != null) geoById.set(id, { lat: b.lat, lng: b.lng, addressName: b.addressName, dongCode: b.dongCode });
    if (b.dongCode && b.umdNm) dongCodeByName.set(b.umdNm, b.dongCode);
  }
  const toGeocode = buildingIds.filter((id) => !geoById.has(id));
  log(`건물 ${buildingIds.length}개 (지오코딩 필요 ${toGeocode.length}개)`);
  const geocodeFailed: string[] = [];
  await pool(toGeocode, 3, async (id) => {
    const t = byBuilding.get(id)!;
    const r = await geocodeBuilding(t);
    if (!r) {
      geocodeFailed.push(`${t.umdNm} ${t.jibun} ${t.buildingName}`.trim());
      return;
    }
    geoById.set(id, r.geo);
    dongs.set(r.dong.code, r.dong);
    dongCodeByName.set(t.umdNm, r.dong.code);
    if (geoById.size % 200 === 0) log(`  지오코딩 ${geoById.size}/${buildingIds.length}`);
  });

  const dongCodeOf = (t: Trade) => geoById.get(t.buildingId)?.dongCode ?? dongCodeByName.get(t.umdNm) ?? null;

  // 3. Transactions
  const writer = db.bulkWriter();
  writer.onWriteError((e) => e.failedAttempts < 5);
  const txDocs = new Map<string, FirebaseFirestore.DocumentData>();
  for (const t of trades) {
    txDocs.set(`transactions/${t.txId}`, { ...t, sidoCode, sigunguCode, dongCode: dongCodeOf(t) });
  }
  const txWritten = await writeChanged(db, writer, txDocs);
  log(`거래 ${trades.length}건 (변경 저장 ${txWritten.size}건)`);

  // 4. Building summaries, computed from all stored trades of each building.
  // Only for buildings that are new, newly geocoded, or had a trade change (saves reads).
  const affected = new Set<string>(toGeocode.filter((id) => geoById.has(id)));
  for (const id of buildingIds) if (!existing.has(id)) affected.add(id);
  for (const t of trades) if (txWritten.has(`transactions/${t.txId}`)) affected.add(t.buildingId);
  const buildingDocs = new Map<string, FirebaseFirestore.DocumentData>();
  await pool([...affected], 10, async (id) => {
    const snap = await db.collection("transactions").where("buildingId", "==", id).get();
    const all = snap.docs.map((d) => d.data() as Trade).filter((t) => !t.cancelled);
    all.sort((a, b) => (a.dealDate < b.dealDate ? 1 : -1));
    const latest = all[0];
    const rep = byBuilding.get(id)!;
    const geo = geoById.get(id);
    buildingDocs.set(`buildings/${id}`, {
      name: (latest ?? rep).buildingName,
      umdNm: rep.umdNm,
      jibun: rep.jibun,
      houseType: rep.houseType,
      buildYear: rep.buildYear,
      sidoCode,
      sigunguCode,
      dongCode: dongCodeOf(rep),
      lat: geo?.lat ?? null,
      lng: geo?.lng ?? null,
      geohash: geo ? geohashForLocation([geo.lat, geo.lng]) : null,
      addressName: geo?.addressName ?? null,
      txCount: all.length,
      latestTx: latest
        ? {
            txId: latest.txId,
            dealDate: latest.dealDate,
            price: latest.price,
            area: latest.area,
            floor: latest.floor,
            pricePerPyeong: latest.pricePerPyeong,
          }
        : null,
    });
  });
  const buildingsWritten = await writeChanged(db, writer, buildingDocs);
  log(`건물 ${buildingIds.length}개 (재계산 ${affected.size}개, 변경 저장 ${buildingsWritten.size}개)`);

  // 5. Monthly stats: 시군구 and 법정동 from this fetch (each month is complete for this 시군구)
  let statsDocs = 0;
  const statDocs = new Map<string, FirebaseFirestore.DocumentData>();
  const dongCodesSeen = new Set<string>();
  for (const ym of months) {
    const active = trades.filter((t) => t.dealYm === ym && !t.cancelled);
    const groups = new Map<string, { level: RegionLevel; parent: string; values: number[] }>();
    groups.set(sigunguCode, { level: "sigungu", parent: sidoCode, values: active.map((t) => t.pricePerPyeong) });
    for (const t of active) {
      const dc = dongCodeOf(t);
      if (!dc) continue;
      dongCodesSeen.add(dc);
      if (!groups.has(dc)) groups.set(dc, { level: "dong", parent: sigunguCode, values: [] });
      groups.get(dc)!.values.push(t.pricePerPyeong);
    }
    // Remove 동 stats for this month that no longer have trades (e.g. all cancelled since last run).
    const stale = await db.collection("region_stats").where("parentCode", "==", sigunguCode).where("ym", "==", ym).get();
    for (const d of stale.docs) if (!groups.has(d.data().regionCode)) writer.delete(d.ref);

    for (const [code, g] of groups) {
      statDocs.set(`region_stats/${code}_${ym}`, {
        regionCode: code,
        level: g.level,
        parentCode: g.parent,
        ym,
        ...computeStats(g.values),
      });
    }
  }
  statsDocs += (await writeChanged(db, writer, statDocs)).size;
  statDocs.clear();

  // 시도 stats: sum of its 시군구 stats for the month
  for (const ym of months) {
    const snap = await db.collection("region_stats").where("parentCode", "==", sidoCode).where("ym", "==", ym).get();
    let count = 0,
      trimmedSum = 0,
      trimmedCount = 0;
    for (const d of snap.docs) {
      const s = d.data();
      count += s.count;
      trimmedSum += s.trimmedSum;
      trimmedCount += s.trimmedCount;
    }
    statDocs.set(`region_stats/${sidoCode}_${ym}`, {
      regionCode: sidoCode,
      level: "sido",
      parentCode: null,
      ym,
      count,
      avgPricePerPyeong: trimmedCount ? Math.round((trimmedSum / trimmedCount) * 10) / 10 : null,
      medianPricePerPyeong: null, // 시군구 중위값을 합칠 수 없어 비움
      trimmedSum: Math.round(trimmedSum * 10) / 10,
      trimmedCount,
    });
  }
  statsDocs += (await writeChanged(db, writer, statDocs)).size;
  log(`월별 통계 변경 저장 ${statsDocs}건`);

  // 6. Regions: names, centers (only looked up once) and 1-year summary
  const sidoName = SIDO_NAMES[sggCd.slice(0, 2)] ?? sggCd.slice(0, 2);
  const sigunguName =
    [...dongs.values()][0]?.sigunguName ??
    ((await db.collection("regions").doc(sigunguCode).get()).data()?.name as string | undefined) ??
    sggCd;
  const regionList: { code: string; level: RegionLevel; name: string; parent: string | null; query: string }[] = [
    { code: sidoCode, level: "sido", name: sidoName, parent: null, query: sidoName },
    { code: sigunguCode, level: "sigungu", name: sigunguName, parent: sidoCode, query: `${sidoName} ${sigunguName}` },
  ];
  for (const code of dongCodesSeen) {
    const name = dongs.get(code)?.name ?? [...dongCodeByName].find(([, c]) => c === code)?.[0] ?? code;
    regionList.push({ code, level: "dong", name, parent: sigunguCode, query: `${sidoName} ${sigunguName} ${name}` });
  }

  const summaryTo = lastMonth();
  const summaryFrom = ymShift(summaryTo, -11);
  const regionDocs = new Map<string, FirebaseFirestore.DocumentData>();
  await pool(regionList, 5, async (r) => {
    const ref = db.collection("regions").doc(r.code);
    const cur = (await ref.get()).data();
    const center =
      cur?.centerLat != null ? { lat: cur.centerLat, lng: cur.centerLng } : await regionCenter(r.query);
    const stats = await db
      .collection("region_stats")
      .where("regionCode", "==", r.code)
      .where("ym", ">=", summaryFrom)
      .get();
    let count = 0,
      trimmedSum = 0,
      trimmedCount = 0;
    for (const d of stats.docs) {
      const s = d.data();
      if (s.ym > summaryTo) continue;
      count += s.count;
      trimmedSum += s.trimmedSum;
      trimmedCount += s.trimmedCount;
    }
    regionDocs.set(ref.path, {
      level: r.level,
      name: r.name,
      parentCode: r.parent,
      centerLat: center?.lat ?? null,
      centerLng: center?.lng ?? null,
      summary1y: {
        fromYm: summaryFrom,
        toYm: summaryTo,
        count,
        avgPricePerPyeong: trimmedCount ? Math.round((trimmedSum / trimmedCount) * 10) / 10 : null,
      },
    });
  });
  const regionsWritten = await writeChanged(db, writer, regionDocs);
  await writer.close();
  log(`지역 ${regionList.length}개 (변경 저장 ${regionsWritten.size}개)`);

  return {
    trades: trades.length,
    cancelled: trades.filter((t) => t.cancelled).length,
    buildings: buildingIds.length,
    geocoded: toGeocode.length - geocodeFailed.length,
    geocodeFailed,
    statsDocs,
    regions: regionList.length,
  };
}
