import type { NextRequest } from "next/server";
import { getAuctions } from "@/lib/auctions/store";
import { AUCTION_KINDS, type AuctionKind } from "@/lib/auctions/types";

/** GET /api/auctions?kind=villa|rebuild → every collected auction item of that kind. */
export async function GET(req: NextRequest) {
  const kind = req.nextUrl.searchParams.get("kind") as AuctionKind | null;
  if (!kind || !AUCTION_KINDS.includes(kind)) return Response.json({ error: "invalid kind" }, { status: 400 });
  const list = await getAuctions(kind);
  return Response.json(list, {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600" },
  });
}
