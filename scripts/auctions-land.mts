/**
 * 신축부지 물건의 토지 정보(지목·용도지역·지역지구·공시지가·도로폭)를 목록 문서에 붙인다.
 *   npm run auctions:land -- --dir <folder of land JSON batches>
 * Each batch file is an array of { pid, ok, lands: [{ jibun, use, area, pnu, price }], position },
 * collected through Aside from the 토지이용계획 column and 위치 text of 옥션원 detail pages
 * (SETUP.md 8-6). Later files win. Items without data keep what they had.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { adminDb } from "@/lib/firebase/admin";
import { parseLand } from "@/lib/auctions/design";
import type { AuctionItem, AuctionLand } from "@/lib/auctions/types";

const { values } = parseArgs({ options: { dir: { type: "string" } } });
if (!values.dir) {
  console.error("usage: npm run auctions:land -- --dir <folder>");
  process.exit(1);
}
type Row = { pid: string; ok: boolean; lands?: { jibun: string; use: string; area: string; price: string }[]; position?: string };
const lands = new Map<string, AuctionLand>();
for (const f of (await readdir(values.dir)).filter((f) => f.endsWith(".json")).sort()) {
  for (const r of JSON.parse(await readFile(path.join(values.dir, f), "utf-8")) as Row[]) {
    if (!r.ok || !r.lands?.length) continue; // an empty page (blocked or not loaded) is not data
    const land = parseLand(r.lands, r.position ?? "");
    if (land) lands.set(r.pid, land);
  }
}

const db = adminDb();
const col = db.collection("auction_index");
const meta = (await col.doc("rebuild").get()).data();
let updated = 0;
let zoned = 0;
for (let i = 0; i < ((meta?.chunks as number) ?? 0); i++) {
  const ref = col.doc(`rebuild-${i}`);
  const items = ((await ref.get()).data()?.items as AuctionItem[]) ?? [];
  let changed = false;
  for (const it of items) {
    const land = lands.get(it.productId);
    if (!land) continue;
    if (JSON.stringify(it.land) !== JSON.stringify(land)) {
      it.land = land;
      changed = true;
      updated++;
    }
    if (land.zone) zoned++;
  }
  if (changed) await ref.set({ items });
}
console.log(`토지 정보 ${lands.size}건 읽음, 목록에 ${updated}건 갱신, 용도지역 확인 ${zoned}건`);
process.exit(0);
