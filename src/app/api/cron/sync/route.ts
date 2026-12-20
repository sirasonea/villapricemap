import type { NextRequest } from "next/server";

/**
 * Daily data sync, called by Vercel Cron (see vercel.json; 19:00 UTC = 04:00 KST).
 * Vercel sends "Authorization: Bearer <CRON_SECRET>".
 * TODO(M1/M5): fetch recent months from data.go.kr, geocode new buildings, rebuild region_stats.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  return Response.json({ ok: true, synced: 0, note: "sync not implemented yet" });
}
