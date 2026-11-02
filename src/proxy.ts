import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

const PUBLIC_PREFIXES = ["/login", "/auth", "/account-inactive"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = await updateSession(request);
  const response = "response" in session ? session.response : session;
  const user = "user" in session ? session.user : null;
  const isPublic =
    pathname === "/" || PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const isCron = pathname.startsWith("/api/cron");

  if (!user && pathname.startsWith("/api") && !isCron) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user && !isPublic && !pathname.startsWith("/api")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (user && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|samples/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|csv|xlsx)$).*)"],
};
