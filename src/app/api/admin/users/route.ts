import { listMembers } from "@/lib/auth/members";
import { PRIVATE, denyUnlessAdmin } from "@/lib/auth/session";

/** GET /api/admin/users → every member, newest first (admin only). */
export async function GET() {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  return Response.json({ members: await listMembers() }, PRIVATE);
}
