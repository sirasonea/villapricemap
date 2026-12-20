import type { NextRequest } from "next/server";
import { getRegions } from "@/lib/data/map";
import type { RegionLevel } from "@/lib/data/types";

const LEVELS: RegionLevel[] = ["sido", "sigungu", "dong"];

/** GET /api/regions?level=dong|sigungu|sido → region bubbles (center + 1-year average 평당가). */
export async function GET(req: NextRequest) {
  const level = req.nextUrl.searchParams.get("level") as RegionLevel | null;
  if (!level || !LEVELS.includes(level)) return Response.json({ error: "invalid level" }, { status: 400 });
  const regions = await getRegions(level);
  return Response.json(
    { level, regions },
    { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}
