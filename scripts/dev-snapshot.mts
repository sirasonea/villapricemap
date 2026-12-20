/**
 * 개발용 로컬 스냅샷: Firestore 없이 data.go.kr + Kakao 로 한 시군구의 건물·거래 JSON 을 만든다.
 *   npm run dev-snapshot -- --sgg 11440 [--months 60]
 * 결과: data/dev/{sgg}.json  (.gitignore 의 data/ 아래)
 * 사용: .env.local 에 DEV_DATA_FILE=data/dev/11440.json → 개발 서버가 Firestore 대신 이 파일을 읽음.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { geohashForLocation } from "geofire-common";
import type { DevSnapshot } from "@/lib/data/types";
import { fetchMonth, geocodeBuilding, lastMonth, monthRange, pool, regionCenter, ymShift } from "@/lib/ingest/pipeline";
import type { Trade } from "@/lib/ingest/normalize";
import { computeStats } from "@/lib/ingest/stats";
import { SIDO_NAMES, sidoRegionCode, sigunguRegionCode, type RegionLevel } from "@/lib/regions";

const { values } = parseArgs({ options: { sgg: { type: "string" }, months: { type: "string", default: "60" } } });
if (!values.sgg || !/^\d{5}$/.test(values.sgg)) {
  console.error("사용법: npm run dev-snapshot -- --sgg 11440 [--months 60]");
  process.exit(1);
}
const to = lastMonth();
const d = new Date(Number(to.slice(0, 4)), Number(to.slice(4)) - Number(values.months), 1);
const months = monthRange(`${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`, to);

const trades: Trade[] = [];
for (const ym of months) trades.push(...(await fetchMonth(values.sgg, ym)));
console.log(`거래 ${trades.length}건`);

const byBuilding = new Map<string, Trade[]>();
for (const t of trades) byBuilding.set(t.buildingId, [...(byBuilding.get(t.buildingId) ?? []), t]);

const buildings: DevSnapshot["buildings"] = [];
const dongOfBuilding = new Map<string, string>();
const dongNames = new Map<string, string>();
let sigunguName = values.sgg;
let done = 0;
await pool([...byBuilding], 3, async ([id, list]) => {
  list.sort((a, b) => (a.dealDate < b.dealDate ? 1 : -1));
  const active = list.filter((t) => !t.cancelled);
  const geo = await geocodeBuilding(list[0]);
  if (++done % 300 === 0) console.log(`  지오코딩 ${done}/${byBuilding.size}`);
  if (!geo) return;
  dongOfBuilding.set(id, geo.dong.code);
  dongNames.set(geo.dong.code, geo.dong.name);
  sigunguName = geo.dong.sigunguName;
  const l = active[0];
  buildings.push({
    id,
    name: (l ?? list[0]).buildingName,
    addressName: geo.geo.addressName,
    umdNm: list[0].umdNm,
    jibun: list[0].jibun,
    buildYear: list[0].buildYear,
    houseType: list[0].houseType,
    lat: geo.geo.lat,
    lng: geo.geo.lng,
    geohash: geohashForLocation([geo.geo.lat, geo.geo.lng]),
    txCount: active.length,
    latest: l ? { dealDate: l.dealDate, price: l.price, area: l.area, floor: l.floor, pricePerPyeong: l.pricePerPyeong } : null,
  });
});

// Monthly stats, same rules as the ingest pipeline: 시군구·동 from trades, 시도 summed from 시군구.
const sggCd = values.sgg;
const sidoCode = sidoRegionCode(sggCd);
const sigunguCode = sigunguRegionCode(sggCd);
const dongByName = new Map<string, string>();
for (const t of trades) {
  const dc = dongOfBuilding.get(t.buildingId);
  if (dc) dongByName.set(t.umdNm, dc);
}
const dongOf = (t: Trade) => dongOfBuilding.get(t.buildingId) ?? dongByName.get(t.umdNm) ?? null;
const stats: DevSnapshot["stats"] = [];
for (const ym of months) {
  const active = trades.filter((t) => t.dealYm === ym && !t.cancelled);
  const groups = new Map<string, number[]>([[sigunguCode, active.map((t) => t.pricePerPyeong)]]);
  for (const t of active) {
    const dc = dongOf(t);
    if (dc) groups.set(dc, [...(groups.get(dc) ?? []), t.pricePerPyeong]);
  }
  for (const [code, v] of groups) stats.push({ regionCode: code, ym, ...computeStats(v) });
  const sgg = stats.find((s) => s.regionCode === sigunguCode && s.ym === ym)!;
  stats.push({ ...sgg, regionCode: sidoCode, medianPricePerPyeong: null });
}

// Regions with center and 1-year summary
const summaryTo = lastMonth();
const summaryFrom = ymShift(summaryTo, -11);
const sidoName = SIDO_NAMES[sggCd.slice(0, 2)] ?? sggCd.slice(0, 2);
const regionList: { code: string; level: RegionLevel; name: string; parent: string | null; query: string }[] = [
  { code: sidoCode, level: "sido", name: sidoName, parent: null, query: sidoName },
  { code: sigunguCode, level: "sigungu", name: sigunguName, parent: sidoCode, query: `${sidoName} ${sigunguName}` },
  ...[...dongNames].map(([code, name]) => ({
    code,
    level: "dong" as const,
    name,
    parent: sigunguCode,
    query: `${sidoName} ${sigunguName} ${name}`,
  })),
];
const regions: DevSnapshot["regions"] = [];
await pool(regionList, 3, async (r) => {
  const center = await regionCenter(r.query);
  if (!center) return console.warn(`  중심점 없음: ${r.query}`);
  const rows = stats.filter((s) => s.regionCode === r.code && s.ym >= summaryFrom && s.ym <= summaryTo);
  const count = rows.reduce((a, s) => a + s.count, 0);
  const tSum = rows.reduce((a, s) => a + s.trimmedSum, 0);
  const tCount = rows.reduce((a, s) => a + s.trimmedCount, 0);
  regions.push({
    code: r.code,
    level: r.level,
    name: r.name,
    parentCode: r.parent,
    lat: center.lat,
    lng: center.lng,
    count,
    avgPricePerPyeong: tCount ? Math.round((tSum / tCount) * 10) / 10 : null,
    fromYm: summaryFrom,
    toYm: summaryTo,
  });
});

const snapshot: DevSnapshot = {
  createdAt: new Date().toISOString(),
  buildings,
  trades: trades.map((t) => ({
    buildingId: t.buildingId,
    txId: t.txId,
    dealDate: t.dealDate,
    price: t.price,
    area: t.area,
    landArea: t.landArea,
    floor: t.floor,
    pricePerPyeong: t.pricePerPyeong,
    dealingGbn: t.dealingGbn,
    cancelled: t.cancelled,
    cancelDate: t.cancelDate,
  })),
  regions,
  stats,
};
await mkdir("data/dev", { recursive: true });
const out = `data/dev/${values.sgg}.json`;
await writeFile(out, JSON.stringify(snapshot));
console.log(`저장: ${out} (건물 ${buildings.length}개, 거래 ${trades.length}건, 지역 ${regions.length}개)`);
process.exit(0);
