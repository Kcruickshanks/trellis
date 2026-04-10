import { NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabase/server";

/**
 * GET /auth/callback
 *
 * Handles Supabase Auth redirects:
 * - Email confirmation links (user clicks "confirm email" in their inbox)
 * - Future: OAuth provider redirects (Google, etc.)
 *
 * Exchanges the auth code for a session, then redirects to /chat.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createAuthClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      // Use x-forwarded-host for production (behind load balancer / Vercel)
      const forwardedHost = request.headers.get("x-forwarded-host");
      const isLocalEnv = process.env.NODE_ENV === "development";

      if (isLocalEnv) {
        return NextResponse.redirect(`${origin}/chat`);
      } else if (forwardedHost) {
        return NextResponse.redirect(`https://${forwardedHost}/chat`);
      } else {
        return NextResponse.redirect(`${origin}/chat`);
      }
    }
  }

  // Auth failed — redirect to login with error
  return NextResponse.redirect(`${origin}/login?error=auth_failed`);
}
