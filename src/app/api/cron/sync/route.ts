import type { NextRequest } from "next/server";
import { runSync } from "@/lib/ingest/sync";

/** Vercel Hobby: up to 300 s per invocation. The sync stops starting new work after ~200 s. */
export const maxDuration = 300;

/**
 * Daily data sync, called by Vercel Cron several times each early morning (vercel.json, KST 02–07 h).
 * Vercel sends "Authorization: Bearer <CRON_SECRET>". See src/lib/ingest/sync.ts.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const logs: string[] = [];
  const report = await runSync({ log: (m) => (console.log(m), logs.push(m)) });
  return Response.json({ ...report, log: logs.slice(-200) }, { status: report.ok ? 200 : 500 });
}
