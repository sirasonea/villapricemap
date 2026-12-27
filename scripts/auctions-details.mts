/**
 * 옥션원 상세 페이지에서 읽은 표(JSON) → 등기부·임차인현황·권리분석을 만들어 Firestore auction_details 에 저장.
 *   npm run auctions:details -- --dir <상세 JSON 폴더>
 * The folder holds batch files written by the Aside collection step (SETUP.md 8-6): arrays of
 * RawDetail (src/lib/auctions/analyze.ts) with `ok: true`. Writes only changed documents.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { adminDb } from "@/lib/firebase/admin";
import { buildDetail, type RawDetail } from "@/lib/auctions/analyze";
import type { AuctionItem } from "@/lib/auctions/types";
import { writeChanged } from "@/lib/ingest/write";

const { values } = parseArgs({ options: { dir: { type: "string" }, at: { type: "string" } } });
if (!values.dir) {
  console.error("usage: npm run auctions:details -- --dir <folder> [--at <ISO time collected>]");
  process.exit(1);
}
const db = adminDb();
const col = db.collection("auction_index");
const minPrice = new Map<string, number | null>();
for (const k of ["villa", "rebuild"]) {
  const meta = (await col.doc(k).get()).data();
  for (let i = 0; i < ((meta?.chunks as number) ?? 0); i++) {
    for (const it of ((await col.doc(`${k}-${i}`).get()).data()?.items as AuctionItem[]) ?? []) minPrice.set(it.productId, it.minPrice);
  }
}
const at = values.at ?? new Date().toISOString();
const docs = new Map<string, FirebaseFirestore.DocumentData>();
const levels: Record<string, number> = {};
let failed = 0;
let blank = 0;
for (const f of (await readdir(values.dir)).filter((f) => f.endsWith(".json")).sort()) {
  const raws = JSON.parse(await readFile(path.join(values.dir, f), "utf-8")) as (RawDetail & { ok: boolean })[];
  for (const r of raws) {
    if (!r.ok) { failed++; continue; }
    // A page with no tables at all was blocked or not loaded: not data.
    if (!r.registries?.length && !r.tenants?.length && !r.notes && !r.summary) { blank++; continue; }
    const d = buildDetail(r, at, minPrice.get(r.pid) ?? null);
    levels[d.analysis.level] = (levels[d.analysis.level] ?? 0) + 1;
    docs.set(`auction_details/${r.pid}`, JSON.parse(JSON.stringify(d)));
  }
}
const written = await writeChanged(db, db.bulkWriter(), docs);

// Copy each item's risk level into the list chunks, so the list can show and filter it.
const risk = new Map([...docs.values()].map((d) => [d.productId as string, d.analysis.level as string]));
const batch = db.batch();
for (const k of ["villa", "rebuild"]) {
  const meta = (await col.doc(k).get()).data();
  for (let i = 0; i < ((meta?.chunks as number) ?? 0); i++) {
    const ref = col.doc(`${k}-${i}`);
    const items = ((await ref.get()).data()?.items as AuctionItem[]) ?? [];
    batch.set(ref, { items: items.map((it) => (risk.has(it.productId) ? { ...it, risk: risk.get(it.productId) } : it)) });
  }
}
await batch.commit();
console.log(`상세 ${docs.size}건 (실패 ${failed}건, 빈 페이지 ${blank}건), 변경 저장 ${written.size}건, 권리분석: ${JSON.stringify(levels)}`);
process.exit(0);
