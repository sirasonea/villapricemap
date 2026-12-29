import type { NextRequest } from "next/server";
import { getBuildingDetail } from "@/lib/data/map";
import { PRIVATE, denyUnlessMember } from "@/lib/auth/session";

/** GET /api/buildings/{id} → building info and all its trades. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/buildings/[id]">) {
  const denied = await denyUnlessMember();
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!/^[0-9a-f]{20}$/.test(id)) return Response.json({ error: "invalid id" }, { status: 400 });
  const building = await getBuildingDetail(id);
  if (!building) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(building, PRIVATE);
}
