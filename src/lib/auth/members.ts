import "server-only";
import { createHash } from "node:crypto";
import { adminDb } from "@/lib/firebase/admin";
import type { Profile } from "./oauth";
import { TRIAL_MS, isAdminMember, type Member, type MemberRow, type MemberStatus, type Provider } from "./types";

/* Members live in Firestore `users/{id}`. A removed member's document stays, so signing in
 * again with the same account does not start a new trial. */

const col = () => adminDb().collection("users");

/** Provider ids may contain characters Firestore or URLs dislike, so the document id is a hash. */
export const memberId = (p: Provider, providerId: string) =>
  `${p}_${createHash("sha256").update(`${p}:${providerId}`).digest("hex").slice(0, 32)}`;
export const MEMBER_ID_RE = /^(kakao|naver|google)_[0-9a-f]{32}$/;

export async function getMember(id: string): Promise<Member | null> {
  const snap = await col().doc(id).get();
  return snap.exists ? (snap.data() as Member) : null;
}

/** First login creates the member and starts the trial; later logins only refresh the profile. */
export async function signIn(p: Provider, profile: Profile): Promise<string> {
  const id = memberId(p, profile.providerId);
  const ref = col().doc(id);
  const now = Date.now();
  const { name, email, emailVerified } = profile;
  await adminDb().runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) {
      tx.update(ref, { name, email, emailVerified, lastLoginAt: now });
      return;
    }
    const member: Member = {
      id, provider: p, name, email, emailVerified,
      status: "pending", createdAt: now, trialEndsAt: now + TRIAL_MS, lastLoginAt: now, statusChangedAt: null,
    };
    tx.create(ref, member);
  });
  return id;
}

export const isAdmin = (m: Member) => isAdminMember(m, process.env.ADMIN_EMAILS);

export async function listMembers(): Promise<MemberRow[]> {
  const snap = await col().orderBy("createdAt", "desc").get();
  return snap.docs.map((d) => d.data() as Member).map((m) => ({ ...m, isAdmin: isAdmin(m) }));
}

export async function setMemberStatus(id: string, status: MemberStatus): Promise<void> {
  await col().doc(id).update({ status, statusChangedAt: Date.now() });
}

/** Erase the member's data for good (개인정보 삭제 요청). The same account may then sign up again with a new trial. */
export async function deleteMember(id: string): Promise<void> {
  await col().doc(id).delete();
}
