import { NextResponse } from "next/server";
import { authorizeSignedInUser } from "@/lib/auth/bootstrap";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextParam = url.searchParams.get("next") || "/dashboard";
  // Only allow same-origin relative paths ("//host" would leave the site).
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";
  const fail = (reason: string) =>
    NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(reason)}`, url.origin));

  if (!code) return fail("missing_code");

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("[auth/callback] exchangeCodeForSession failed:", error);
      return fail("auth");
    }
    const { data } = await supabase.auth.getUser();
    if (!data.user) return fail("auth");

    const authorization = await authorizeSignedInUser(data.user);
    if (authorization.status !== "active") {
      return NextResponse.redirect(new URL("/account-inactive", url.origin));
    }
    return NextResponse.redirect(new URL(next, url.origin));
  } catch (err) {
    console.error("[auth/callback] sign-in failed:", err);
    const message = err instanceof Error ? err.message : "";
    if (message.includes("service role")) return fail("server_config");
    if (message.includes("Profile was not created")) return fail("profile_missing");
    if (message.includes("Supabase is not configured")) return fail("server_config");
    return fail("server");
  }
}
