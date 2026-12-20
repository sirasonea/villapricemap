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
import { fetchMonth, geocodeBuilding, lastMonth, monthRange, pool } from "@/lib/ingest/pipeline";
import type { Trade } from "@/lib/ingest/normalize";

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
let done = 0;
await pool([...byBuilding], 3, async ([id, list]) => {
  list.sort((a, b) => (a.dealDate < b.dealDate ? 1 : -1));
  const active = list.filter((t) => !t.cancelled);
  const geo = await geocodeBuilding(list[0]);
  if (++done % 300 === 0) console.log(`  지오코딩 ${done}/${byBuilding.size}`);
  if (!geo) return;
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
};
await mkdir("data/dev", { recursive: true });
const out = `data/dev/${values.sgg}.json`;
await writeFile(out, JSON.stringify(snapshot));
console.log(`저장: ${out} (건물 ${buildings.length}개, 거래 ${trades.length}건)`);
process.exit(0);
