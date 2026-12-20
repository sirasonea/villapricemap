import type { NextRequest } from "next/server";
import { getTileBuildings } from "@/lib/data/buildings";
import { TILE_RE } from "@/lib/geo";

/** GET /api/tiles/{geohash6} → buildings (markers) in that tile. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/tiles/[hash]">) {
  const { hash } = await ctx.params;
  if (!TILE_RE.test(hash)) return Response.json({ error: "invalid tile" }, { status: 400 });
  const buildings = await getTileBuildings(hash);
  return Response.json(
    { tile: hash, buildings },
    { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}
