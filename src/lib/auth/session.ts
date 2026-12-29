import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { requireEnv } from "@/lib/env";
import { getMember, isAdmin } from "./members";
import { sign, verify } from "./token";
import { accessOf, canUse, type Access, type Member } from "./types";

const COOKIE = "vm_session";
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

export function authSecret(): string {
  const s = requireEnv("AUTH_SECRET");
  if (s.length < 32) throw new Error("AUTH_SECRET 은 32자 이상이어야 합니다. (SETUP.md 참고)");
  return s;
}

export const cookieOptions = (maxAgeMs: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: Math.floor(maxAgeMs / 1000),
});

export async function startSession(memberId: string) {
  (await cookies()).set(COOKIE, sign({ uid: memberId }, SESSION_MS, authSecret()), cookieOptions(SESSION_MS));
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export interface Viewer {
  member: Member;
  access: Access;
  /** ms left of the free trial (0 or less when it is over) */
  trialLeftMs: number;
}

// The map calls many API routes at once; remember a member briefly to save Firestore reads.
// A removal therefore reaches a running server instance within this time.
const MEMO_MS = 30_000;
const memo = new Map<string, { at: number; member: Member | null }>();
export const forgetMember = (id: string) => memo.delete(id);

/** The signed-in member and what they may do now. The cookie holds only the id: rights are read from Firestore. */
export async function getViewer(fresh = false): Promise<Viewer | null> {
  // Trial and token expiry depend on the current time, so never prerender or prefetch this.
  await connection();
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const uid = verify<{ uid?: string }>(token, authSecret())?.uid;
  if (!uid) return null;
  const now = Date.now();
  let hit = memo.get(uid);
  if (fresh || !hit || now - hit.at > MEMO_MS) {
    hit = { at: now, member: await getMember(uid) };
    if (memo.size > 1000) memo.clear();
    memo.set(uid, hit);
  }
  if (!hit.member) return null;
  return { member: hit.member, access: accessOf(hit.member, isAdmin(hit.member), now), trialLeftMs: hit.member.trialEndsAt - now };
}

/** Members-only responses must never be stored by the CDN. */
export const PRIVATE = { headers: { "Cache-Control": "private, no-store" } };
const deny = (status: number, error: string) => Response.json({ error }, { status, ...PRIVATE });

/** Call first in every data route: returns the refusal to send, or null when the caller may go on. */
export async function denyUnlessMember(): Promise<Response | null> {
  const v = await getViewer();
  if (!v) return deny(401, "login required");
  return canUse(v.access) ? null : deny(403, v.access);
}

export async function denyUnlessAdmin(): Promise<Response | null> {
  const v = await getViewer(true);
  if (!v) return deny(401, "login required");
  return v.access === "admin" ? null : deny(403, "admin only");
}
