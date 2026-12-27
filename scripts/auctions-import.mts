/**
 * 옥션원에서 수집한 경매 물건 JSON 을 좌표를 붙여 Firestore(auction_index)에 저장.
 *   npm run auctions:import -- --kind villa --file data/auctions/villa.json
 * The JSON is an array of RawAuctionItem (src/lib/auctions/types.ts), written by the Aside
 * collection step (see SETUP.md "경매 물건 수집"). Coordinates already stored for a productId
 * are reused, so a refresh only geocodes new items.
 */
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { adminDb } from "@/lib/firebase/admin";
import { searchAddress } from "@/lib/kakao";
import { AUCTION_CHUNK } from "@/lib/auctions/store";
import { AUCTION_KINDS, auctionUrl, type AuctionItem, type AuctionKind, type RawAuctionItem } from "@/lib/auctions/types";
import { pool } from "@/lib/ingest/write";

const { values } = parseArgs({ options: { kind: { type: "string" }, file: { type: "string" }, at: { type: "string" } } });
const kind = values.kind as AuctionKind;
if (!AUCTION_KINDS.includes(kind) || !values.file) {
  console.error("usage: npm run auctions:import -- --kind villa|rebuild --file <json> [--at <ISO time collected>]");
  process.exit(1);
}
const raw = JSON.parse(await readFile(values.file, "utf-8")) as RawAuctionItem[];
const db = adminDb();
const col = db.collection("auction_index");

// Coordinates (and 권리분석/토지 results) we already have.
const known = new Map<string, { lat: number | null; lng: number | null; risk?: AuctionItem["risk"]; land?: AuctionItem["land"] }>();
for (const k of AUCTION_KINDS) {
  const meta = (await col.doc(k).get()).data();
  for (let i = 0; i < ((meta?.chunks as number) ?? 0); i++) {
    for (const it of ((await col.doc(`${k}-${i}`).get()).data()?.items as AuctionItem[]) ?? []) {
      if (it.lat != null) known.set(it.productId, { lat: it.lat, lng: it.lng, risk: it.risk, land: it.land });
    }
  }
}

/** "서울 마포구 망원동 123-4 3층 301호 (망원로 1)" → "서울 마포구 망원동 123-4" */
export function jibunAddress(address: string): string {
  const s = address.replace(/\(.*?\)/g, " ").replace(/\[.*?\]/g, " ").replace(/,/g, " ");
  const tokens = s.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const t of tokens) {
    out.push(t);
    if (/^(산)?\d+(-\d+)?(번지)?$/.test(t)) break;
  }
  return out.join(" ").replace(/번지$/, "");
}

async function geocode(address: string) {
  const q = jibunAddress(address);
  for (const query of [q, address]) {
    const docs = await searchAddress(query, 1).catch(() => []);
    if (docs[0]) return { lat: Number(docs[0].y), lng: Number(docs[0].x) };
  }
  return { lat: null, lng: null };
}

const failed: string[] = [];
let reused = 0;
const items: AuctionItem[] = await pool(raw, 3, async (r) => {
  let geo = known.get(r.productId);
  if (geo) reused++;
  else {
    geo = await geocode(r.address);
    if (geo.lat == null) failed.push(r.address);
  }
  const item: AuctionItem = { ...r, id: r.productId, kind, url: auctionUrl(r.productId), lat: geo.lat, lng: geo.lng };
  if (geo.risk) item.risk = geo.risk;
  if (geo.land) item.land = geo.land;
  return item;
});
items.sort((a, b) => (a.saleDate ?? "9999").localeCompare(b.saleDate ?? "9999") || a.id.localeCompare(b.id));

const oldChunks = ((await col.doc(kind).get()).data()?.chunks as number) ?? 0;
const chunks = Math.max(1, Math.ceil(items.length / AUCTION_CHUNK));
const batch = db.batch();
for (let i = 0; i < chunks; i++) {
  batch.set(col.doc(`${kind}-${i}`), { items: items.slice(i * AUCTION_CHUNK, (i + 1) * AUCTION_CHUNK) });
}
for (let i = chunks; i < oldChunks; i++) batch.delete(col.doc(`${kind}-${i}`));
batch.set(col.doc(kind), { kind, chunks, count: items.length, collectedAt: values.at ?? new Date().toISOString() });
await batch.commit();

console.log(`${kind}: ${items.length}건 저장 (문서 ${chunks}개), 좌표 재사용 ${reused}건, 새로 찾음 ${items.length - reused - failed.length}건, 실패 ${failed.length}건`);
if (failed.length) console.log("좌표 실패:", failed.slice(0, 20).join(" | "));
process.exit(0);
