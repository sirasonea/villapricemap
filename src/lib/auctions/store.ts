import "server-only";
import { cacheLife } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import type { AuctionDetail, AuctionItem, AuctionKind, AuctionList } from "./types";

/*
 * Auction lists live in `auction_index/{kind}` (meta: collectedAt, chunks) and
 * `auction_index/{kind}-{n}` (items, ≤ CHUNK each, so a doc stays well under 1 MiB).
 * A whole list costs 1 + chunks reads.
 */

export const AUCTION_CHUNK = 800;

export async function getAuctions(kind: AuctionKind): Promise<AuctionList> {
  "use cache";
  cacheLife("minutes");
  const col = adminDb().collection("auction_index");
  const meta = (await col.doc(kind).get()).data();
  if (!meta) return { kind, collectedAt: null, items: [] };
  const chunks = await Promise.all(
    Array.from({ length: meta.chunks as number }, (_, i) => col.doc(`${kind}-${i}`).get()),
  );
  return {
    kind,
    collectedAt: (meta.collectedAt as string) ?? null,
    items: chunks.flatMap((d) => (d.data()?.items as AuctionItem[]) ?? []),
  };
}

/** One item's 등기부·임차인·권리분석 (`auction_details/{productId}`), 1 read. */
export async function getAuctionDetail(productId: string): Promise<AuctionDetail | null> {
  "use cache";
  cacheLife("minutes");
  const snap = await adminDb().collection("auction_details").doc(productId).get();
  if (!snap.exists) return null;
  // updatedAt is a Firestore Timestamp (a class), which the cache cannot serialize.
  const detail = snap.data()!;
  delete detail.updatedAt;
  return detail as AuctionDetail;
}
