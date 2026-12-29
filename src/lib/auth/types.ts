/* Members and access rules. Pure: shared by server, client and tests. */

export const PROVIDERS = ["kakao", "naver", "google"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const isProvider = (v: string): v is Provider => (PROVIDERS as readonly string[]).includes(v);
export const PROVIDER_LABEL: Record<Provider, string> = { kakao: "카카오", naver: "네이버", google: "구글" };

/** Every new member may use the service for this long without approval. */
export const TRIAL_MS = 3 * 24 * 60 * 60 * 1000;

export type MemberStatus = "pending" | "approved" | "removed";

export interface Member {
  id: string;
  provider: Provider;
  name: string;
  email: string | null;
  /** The provider confirmed that this member owns the email. */
  emailVerified: boolean;
  status: MemberStatus;
  /** Epoch ms */
  createdAt: number;
  trialEndsAt: number;
  lastLoginAt: number;
  statusChangedAt: number | null;
}

/** Admin screen row. */
export interface MemberRow extends Member {
  isAdmin: boolean;
}

export type Access = "admin" | "approved" | "trial" | "expired" | "removed";

export function accessOf(m: Pick<Member, "status" | "trialEndsAt">, isAdmin: boolean, now: number): Access {
  if (isAdmin) return "admin";
  if (m.status === "removed") return "removed";
  if (m.status === "approved") return "approved";
  return now < m.trialEndsAt ? "trial" : "expired";
}

export const canUse = (a: Access) => a === "admin" || a === "approved" || a === "trial";

/** "2일 3시간" style remaining time. */
export function remaining(ms: number): string {
  const h = Math.max(1, Math.ceil(ms / 3_600_000));
  return h >= 24 ? `${Math.floor(h / 24)}일${h % 24 ? ` ${h % 24}시간` : ""}` : `${h}시간`;
}

/**
 * Admins are listed by email (ADMIN_EMAILS), so only an email the provider has verified counts.
 * Naver does not say whether the email is verified, so a Naver login can never be an admin.
 */
export function isAdminMember(m: Pick<Member, "provider" | "email" | "emailVerified">, adminEmails: string | undefined): boolean {
  if (!m.email || !m.emailVerified || m.provider === "naver") return false;
  const list = (adminEmails ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(m.email.toLowerCase());
}
