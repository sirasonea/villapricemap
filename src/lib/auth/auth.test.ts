import assert from "node:assert/strict";
import { test } from "node:test";
import { authorizeUrl, fetchProfile } from "./oauth";
import { sign, verify } from "./token";
import { TRIAL_MS, accessOf, canUse, isAdminMember, remaining } from "./types";

const T0 = 1_800_000_000_000;
const m = (status: "pending" | "approved" | "removed") => ({ status, trialEndsAt: T0 + TRIAL_MS });

test("new members get exactly 3 days, then need approval", () => {
  assert.equal(TRIAL_MS, 72 * 3_600_000);
  assert.equal(accessOf(m("pending"), false, T0), "trial");
  assert.equal(accessOf(m("pending"), false, T0 + TRIAL_MS - 1), "trial");
  assert.equal(accessOf(m("pending"), false, T0 + TRIAL_MS), "expired");
  assert.equal(accessOf(m("approved"), false, T0 + 100 * TRIAL_MS), "approved");
});

test("removal wins even during the trial; admins are never locked out", () => {
  assert.equal(accessOf(m("removed"), false, T0), "removed");
  assert.equal(accessOf(m("removed"), true, T0), "admin");
  assert.deepEqual((["admin", "approved", "trial", "expired", "removed"] as const).map(canUse), [true, true, true, false, false]);
});

test("admin needs a listed, verified, non-Naver email", () => {
  const a = { provider: "google" as const, email: "Boss@Example.com", emailVerified: true };
  assert.equal(isAdminMember(a, "x@example.com, boss@example.com"), true);
  assert.equal(isAdminMember({ ...a, emailVerified: false }, "boss@example.com"), false);
  assert.equal(isAdminMember({ ...a, provider: "naver" }, "boss@example.com"), false);
  assert.equal(isAdminMember({ ...a, email: null }, "boss@example.com"), false);
  assert.equal(isAdminMember(a, undefined), false);
});

test("tokens: tampered, expired, foreign and malformed ones are refused", () => {
  const t = sign({ uid: "u1" }, 1000, "s1", T0);
  assert.equal(verify<{ uid: string }>(t, "s1", T0 + 999)?.uid, "u1");
  assert.equal(verify(t, "s1", T0 + 1000), null);
  assert.equal(verify(t, "s2", T0), null);
  const forged = Buffer.from(JSON.stringify({ uid: "admin", exp: T0 * 2 })).toString("base64url");
  assert.equal(verify(`${forged}.${t.split(".")[1]}`, "s1", T0), null);
  for (const bad of [undefined, "", "a", "a.b", `${t}.x`]) assert.equal(verify(bad, "s1", T0), null);
});

test("remaining time label", () => {
  assert.equal(remaining(TRIAL_MS), "3일");
  assert.equal(remaining(TRIAL_MS - 3_600_000), "2일 23시간");
  assert.equal(remaining(1), "1시간");
});

test("each provider's profile is read correctly", async (t) => {
  for (const p of ["KAKAO", "NAVER", "GOOGLE"]) {
    process.env[`${p}_LOGIN_CLIENT_ID`] = "id";
    process.env[`${p}_LOGIN_CLIENT_SECRET`] = "secret";
  }
  let profile: unknown;
  let token: unknown = { access_token: "tok" };
  const calls: RequestInit[] = [];
  t.mock.method(globalThis, "fetch", async (_u: string, init: RequestInit) => {
    calls.push(init);
    return Response.json(init.method === "POST" ? token : profile);
  });
  const get = (p: "kakao" | "naver" | "google") => fetchProfile(p, "https://x.test", "c", "s");

  profile = { id: 12, kakao_account: { email: "k@x.test", is_email_valid: true, is_email_verified: true, profile: { nickname: "별명" } } };
  assert.deepEqual(await get("kakao"), { providerId: "12", name: "별명", email: "k@x.test", emailVerified: true });
  assert.equal((calls[0].body as URLSearchParams).get("redirect_uri"), "https://x.test/api/auth/kakao/callback");
  profile = { id: 12 };
  assert.deepEqual(await get("kakao"), { providerId: "12", name: "이름 없음", email: null, emailVerified: false });
  profile = { response: { id: "n/1", name: "이름", email: "n@x.test" } };
  assert.deepEqual(await get("naver"), { providerId: "n/1", name: "이름", email: "n@x.test", emailVerified: false });
  profile = { sub: "9", name: "G", email: "g@x.test", email_verified: true };
  assert.deepEqual(await get("google"), { providerId: "9", name: "G", email: "g@x.test", emailVerified: true });
  profile = {};
  await assert.rejects(get("google"));
  token = { error: "invalid_request" };
  await assert.rejects(get("naver"));
  assert.match(authorizeUrl("google", "https://x.test", "st"), /scope=openid\+email\+profile/);
});
