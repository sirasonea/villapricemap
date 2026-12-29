import type { NextRequest } from "next/server";
import { getRegionTrend } from "@/lib/data/map";
import { PRIVATE, denyUnlessMember } from "@/lib/auth/session";

/** GET /api/regions/{10-digit code} → region info and monthly stats (trend panel). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/regions/[code]">) {
  const denied = await denyUnlessMember();
  if (denied) return denied;
  const { code } = await ctx.params;
  if (!/^\d{10}$/.test(code)) return Response.json({ error: "invalid code" }, { status: 400 });
  const trend = await getRegionTrend(code);
  if (!trend) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(trend, PRIVATE);
}
