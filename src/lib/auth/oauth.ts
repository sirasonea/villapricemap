import "server-only";
import type { Provider } from "./types";

/* OAuth 2.0 authorization-code login for each provider. Runs on the server only. */

export interface Profile {
  providerId: string;
  name: string;
  email: string | null;
  emailVerified: boolean;
}

interface Config {
  authorizeUrl: string;
  tokenUrl: string;
  profileUrl: string;
  scope?: string;
  id: () => string | undefined;
  secret: () => string | undefined;
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  parse: (j: any) => { id: unknown; name?: string; email?: string; emailVerified?: boolean };
}

const CONFIG: Record<Provider, Config> = {
  kakao: {
    authorizeUrl: "https://kauth.kakao.com/oauth/authorize",
    tokenUrl: "https://kauth.kakao.com/oauth/token",
    profileUrl: "https://kapi.kakao.com/v2/user/me",
    // Kakao Login uses the app's REST API key as client_id.
    id: () => process.env.KAKAO_LOGIN_CLIENT_ID || process.env.KAKAO_REST_API_KEY,
    secret: () => process.env.KAKAO_LOGIN_CLIENT_SECRET,
    parse: (j) => ({
      id: j.id,
      name: j.kakao_account?.profile?.nickname ?? j.properties?.nickname,
      email: j.kakao_account?.email,
      emailVerified: j.kakao_account?.is_email_valid === true && j.kakao_account?.is_email_verified === true,
    }),
  },
  naver: {
    authorizeUrl: "https://nid.naver.com/oauth2.0/authorize",
    tokenUrl: "https://nid.naver.com/oauth2.0/token",
    profileUrl: "https://openapi.naver.com/v1/nid/me",
    id: () => process.env.NAVER_LOGIN_CLIENT_ID,
    secret: () => process.env.NAVER_LOGIN_CLIENT_SECRET,
    parse: (j) => ({ id: j.response?.id, name: j.response?.name ?? j.response?.nickname, email: j.response?.email }),
  },
  google: {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    profileUrl: "https://openidconnect.googleapis.com/v1/userinfo",
    scope: "openid email profile",
    id: () => process.env.GOOGLE_LOGIN_CLIENT_ID,
    secret: () => process.env.GOOGLE_LOGIN_CLIENT_SECRET,
    parse: (j) => ({ id: j.sub, name: j.name, email: j.email, emailVerified: j.email_verified === true }),
  },
};

/** A login button is shown only when both keys of the provider are set. */
export const isConfigured = (p: Provider) => Boolean(CONFIG[p].id() && CONFIG[p].secret());

export const callbackUrl = (origin: string, p: Provider) => `${origin}/api/auth/${p}/callback`;

export function authorizeUrl(p: Provider, origin: string, state: string): string {
  const c = CONFIG[p];
  const u = new URL(c.authorizeUrl);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", c.id()!);
  u.searchParams.set("redirect_uri", callbackUrl(origin, p));
  u.searchParams.set("state", state);
  if (c.scope) u.searchParams.set("scope", c.scope);
  return u.toString();
}

/** Exchange the code for the member's profile. Tokens are used once and never stored. */
export async function fetchProfile(p: Provider, origin: string, code: string, state: string): Promise<Profile> {
  const c = CONFIG[p];
  const tokenRes = await fetch(c.tokenUrl, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: c.id()!,
      client_secret: c.secret()!,
      redirect_uri: callbackUrl(origin, p),
      code,
      state,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  // Naver answers 200 with an "error" field, so check for the token itself.
  const token = await tokenRes.json().catch(() => null);
  if (!tokenRes.ok || !token?.access_token) throw new Error(`${p} token ${tokenRes.status} ${token?.error ?? ""}`);

  const res = await fetch(c.profileUrl, {
    headers: { Authorization: `Bearer ${token.access_token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`${p} profile ${res.status}`);
  const v = c.parse(await res.json());
  if (v.id == null || v.id === "") throw new Error(`${p} profile has no id`);
  return {
    providerId: String(v.id),
    name: (v.name ?? "").trim().slice(0, 60) || "이름 없음",
    email: v.email?.trim() || null,
    emailVerified: v.emailVerified === true,
  };
}
