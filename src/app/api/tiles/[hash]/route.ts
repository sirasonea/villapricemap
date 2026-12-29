import type { NextRequest } from "next/server";
import { getTileBuildings } from "@/lib/data/map";
import { TILE_RE } from "@/lib/geo";
import { PRIVATE, denyUnlessMember } from "@/lib/auth/session";

/** GET /api/tiles/{geohash6} → buildings (markers) in that tile. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/tiles/[hash]">) {
  const denied = await denyUnlessMember();
  if (denied) return denied;
  const { hash } = await ctx.params;
  if (!TILE_RE.test(hash)) return Response.json({ error: "invalid tile" }, { status: 400 });
  const buildings = await getTileBuildings(hash);
  return Response.json(
    { tile: hash, buildings },
    PRIVATE,
  );
}
