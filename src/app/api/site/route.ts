import type { NextRequest } from "next/server";
import { PRIVATE, denyUnlessMember } from "@/lib/auth/session";
import type { SiteInfo } from "@/lib/develop/site";
import { findLot, getSite } from "@/lib/land";

/** GET /api/site?address= → 토지이용계획, 지구단위계획구역, 건축물대장 of one lot (개발가설계). */
export async function GET(req: NextRequest) {
  const denied = await denyUnlessMember();
  if (denied) return denied;
  const address = req.nextUrl.searchParams.get("address")?.trim() ?? "";
  if (address.length < 4 || address.length > 200) return Response.json({ error: "주소를 입력하세요" }, { status: 400 });
  const lot = await findLot(address);
  if (!lot) return Response.json({ error: "지번을 찾지 못했습니다. 동과 번지까지 넣어 주세요." }, { status: 404 });
  const site: SiteInfo = { ...lot, ...(await getSite(lot.pnu, lot.lat, lot.lng)) };
  return Response.json(site, PRIVATE);
}
