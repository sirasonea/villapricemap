import { endSession } from "@/lib/auth/session";

/** POST /api/auth/logout */
export async function POST() {
  await endSession();
  return new Response(null, { status: 204 });
}
