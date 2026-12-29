import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { authorizeUrl, isConfigured } from "@/lib/auth/oauth";
import { authSecret, cookieOptions } from "@/lib/auth/session";
import { sign } from "@/lib/auth/token";
import { isProvider } from "@/lib/auth/types";

const STATE_MS = 10 * 60 * 1000;

/** GET /api/auth/{provider}/login → the provider's login page. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/auth/[provider]/login">) {
  const { provider } = await ctx.params;
  if (!isProvider(provider) || !isConfigured(provider)) return new Response("Not Found", { status: 404 });
  const state = randomBytes(24).toString("hex");
  (await cookies()).set("vm_oauth", sign({ provider, state }, STATE_MS, authSecret()), cookieOptions(STATE_MS));
  return NextResponse.redirect(authorizeUrl(provider, req.nextUrl.origin, state));
}
