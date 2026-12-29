import { getAuctionDetail } from "@/lib/auctions/store";
import { PRIVATE, denyUnlessMember } from "@/lib/auth/session";

/** GET /api/auctions/{productId} → 등기부·임차인현황·권리분석 of one auction item. */
export async function GET(_req: Request, ctx: RouteContext<"/api/auctions/[id]">) {
  const denied = await denyUnlessMember();
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!/^\d{1,12}$/.test(id)) return Response.json({ error: "invalid id" }, { status: 400 });
  const detail = await getAuctionDetail(id);
  if (!detail) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(detail, PRIVATE);
}
