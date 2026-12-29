import type { NextRequest } from "next/server";
import { MEMBER_ID_RE, deleteMember, getMember, isAdmin, setMemberStatus } from "@/lib/auth/members";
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

/** DELETE /api/admin/users/{id}: erase the member's data; cannot be undone (admin only). */
export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/admin/users/[id]">) {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!MEMBER_ID_RE.test(id)) return Response.json({ error: "invalid request" }, { status: 400 });
  const member = await getMember(id);
  if (!member) return Response.json({ error: "이미 삭제된 회원입니다" }, { status: 404 });
  if (isAdmin(member)) return Response.json({ error: "관리자 계정은 삭제할 수 없습니다" }, { status: 409 });
  await deleteMember(id);
  forgetMember(id);
  return Response.json({ ok: true }, PRIVATE);
}
