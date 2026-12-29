import type { NextRequest } from "next/server";
import { MEMBER_ID_RE, getMember, isAdmin, setMemberStatus } from "@/lib/auth/members";
import { PRIVATE, denyUnlessAdmin, forgetMember } from "@/lib/auth/session";

/** PATCH /api/admin/users/{id} { status: "approved" | "removed" } (admin only). */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/admin/users/[id]">) {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  const { id } = await ctx.params;
  const status = (await req.json().catch(() => null))?.status;
  if (!MEMBER_ID_RE.test(id) || (status !== "approved" && status !== "removed")) {
    return Response.json({ error: "invalid request" }, { status: 400 });
  }
  const member = await getMember(id);
  if (!member) return Response.json({ error: "not found" }, { status: 404 });
  if (isAdmin(member)) return Response.json({ error: "관리자 계정은 바꿀 수 없습니다" }, { status: 409 });
  await setMemberStatus(id, status);
  forgetMember(id);
  return Response.json({ ok: true }, PRIVATE);
}
