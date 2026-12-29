import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { signIn } from "@/lib/auth/members";
import { fetchProfile, isConfigured } from "@/lib/auth/oauth";
import { authSecret, forgetMember, startSession } from "@/lib/auth/session";
import { verify } from "@/lib/auth/token";
import { isProvider } from "@/lib/auth/types";

/** GET /api/auth/{provider}/callback ← the provider returns here with a one-time code. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/auth/[provider]/callback">) {
  const { provider } = await ctx.params;
  if (!isProvider(provider) || !isConfigured(provider)) return new Response("Not Found", { status: 404 });
  const back = (error?: string) => NextResponse.redirect(new URL(error ? `/?login=${error}` : "/", req.nextUrl.origin));

  const jar = await cookies();
  const saved = verify<{ provider: string; state: string }>(jar.get("vm_oauth")?.value, authSecret());
  jar.delete("vm_oauth");
  const q = req.nextUrl.searchParams;
  if (q.get("error")) return back("cancelled");
  const code = q.get("code");
  // The state must be the one this browser was given for this provider (login CSRF).
  if (!code || !saved || saved.provider !== provider || saved.state !== q.get("state")) return back("expired");
  try {
    const id = await signIn(provider, await fetchProfile(provider, req.nextUrl.origin, code, saved.state));
    forgetMember(id);
    await startSession(id);
    return back();
  } catch (e) {
    console.error("login failed:", e instanceof Error ? e.message : e);
    return back("failed");
  }
}
