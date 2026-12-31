import { PRIVATE, denyUnlessMember } from "@/lib/auth/session";
import { getRedevZones } from "@/lib/redev/store";

/** GET /api/redev → every 재개발·재건축 zone with its stage, dates and boundary. */
export async function GET() {
  const denied = await denyUnlessMember();
  if (denied) return denied;
  return Response.json(await getRedevZones(), PRIVATE);
}
