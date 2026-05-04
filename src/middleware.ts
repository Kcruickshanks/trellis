import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

/** Routes that do not require authentication. */
const PUBLIC_PATHS = ["/", "/login", "/auth/callback", "/pricing", "/blog", "/help", "/about"];
// /api/cron — pg_cron + manual fires; auth via CRON_SECRET bearer in handler.
// /api/admin — operator tools (e.g., memory-cleanup); same CRON_SECRET pattern.
const PUBLIC_PREFIXES = ["/api/cron", "/api/admin"];

function isPublicRoute(pathname: string): boolean {
  if (PUBLIC_PATHS.includes(pathname)) return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export async function middleware(request: NextRequest) {
  const { user, response } = await updateSession(request);

  if (!user && !isPublicRoute(request.nextUrl.pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all routes except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico, sitemap.xml, robots.txt
     * - image files
     * - .well-known/workflow/* — WDK's internal hook/stream endpoints
     *   must bypass the auth redirect (Stage 3 requirement).
     */
    "/((?!_next/static|_next/image|favicon.ico|sitemap\\.xml|robots\\.txt|\\.well-known/workflow/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
