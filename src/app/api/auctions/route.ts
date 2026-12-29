import type { NextRequest } from "next/server";
import { getAuctions } from "@/lib/auctions/store";
import { AUCTION_KINDS, type AuctionKind } from "@/lib/auctions/types";
import { PRIVATE, denyUnlessMember } from "@/lib/auth/session";

/** GET /api/auctions?kind=villa|rebuild → every collected auction item of that kind. */
export async function GET(req: NextRequest) {
  const denied = await denyUnlessMember();
  if (denied) return denied;
  const kind = req.nextUrl.searchParams.get("kind") as AuctionKind | null;
  if (!kind || !AUCTION_KINDS.includes(kind)) return Response.json({ error: "invalid kind" }, { status: 400 });
  const list = await getAuctions(kind);
  return Response.json(list, PRIVATE);
}
