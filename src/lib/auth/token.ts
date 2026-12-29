import { createHmac, timingSafeEqual } from "node:crypto";

/* Signed, expiring tokens for cookies: base64url(JSON) + "." + HMAC-SHA256. */

const mac = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest();

export function sign(data: Record<string, unknown>, ttlMs: number, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ ...data, exp: now + ttlMs })).toString("base64url");
  return `${body}.${mac(body, secret).toString("base64url")}`;
}

export function verify<T>(token: string | undefined, secret: string, now = Date.now()): T | null {
  const [body, sig, extra] = (token ?? "").split(".");
  if (!body || !sig || extra !== undefined) return null;
  const given = Buffer.from(sig, "base64url");
  const want = mac(body, secret);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf-8"));
    return typeof data.exp === "number" && data.exp > now ? (data as T) : null;
  } catch {
    return null;
  }
}
