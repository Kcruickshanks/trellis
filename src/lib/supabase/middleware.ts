import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Creates a Supabase auth client for Next.js middleware.
 * Refreshes the auth session token and returns the verified user.
 * Cookies must be forwarded on both request and response objects.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    return { user: null, response: supabaseResponse };
  }

  const supabase = createServerClient(supabaseUrl, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        // Set cookies on the request (for downstream server code)
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        // Recreate the response to pick up the updated request cookies
        supabaseResponse = NextResponse.next({ request });
        // Set cookies on the response (for the browser)
        for (const { name, value, options } of cookiesToSet) {
          supabaseResponse.cookies.set(name, value, options);
        }
      },
    },
  });

  // IMPORTANT: Do not add any code between createServerClient and getUser().
  // A middleware pre-flight could cause issues with token refresh.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { user, response: supabaseResponse };
}
