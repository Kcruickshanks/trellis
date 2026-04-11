"use client";

import { Suspense, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createAuthBrowserClient } from "@/lib/supabase/client";

type Mode = "sign-in" | "sign-up";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center px-6 bg-[var(--color-bg-primary)]">
          <div className="max-w-md w-full text-center">
            <h1 className="font-[family-name:var(--font-display)] text-4xl font-semibold text-accent-primary">
              Welcome to Trellis
            </h1>
          </div>
        </main>
      }
    >
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  // Show error from callback redirect
  useEffect(() => {
    if (searchParams.get("error") === "auth_failed") {
      setError("Authentication failed. Please try again.");
    }
  }, [searchParams]);

  // If already authenticated, redirect to /chat
  useEffect(() => {
    const supabase = createAuthBrowserClient();
    supabase.auth.getUser().then(({ data: { user } }: { data: { user: unknown } }) => {
      if (user) router.push("/chat");
    });
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createAuthBrowserClient();

    if (mode === "sign-up") {
      const { error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }

      // Show "check your email" message
      setCheckEmail(true);
      setLoading(false);
    } else {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError) {
        setError(signInError.message);
        setLoading(false);
        return;
      }

      router.push("/chat");
    }
  }

  // Post-signup confirmation screen
  if (checkEmail) {
    return (
      <main className="min-h-screen flex items-center justify-center px-6 bg-[var(--color-bg-primary)]">
        <div className="max-w-md w-full text-center space-y-6">
          <h1 className="font-[family-name:var(--font-display)] text-4xl font-semibold text-accent-primary">
            Check your email
          </h1>
          <p className="text-text-secondary text-lg leading-relaxed">
            We sent a confirmation link to{" "}
            <span className="font-medium text-text-primary">{email}</span>.
            Click the link to activate your account, then come back to sign in.
          </p>
          <button
            onClick={() => {
              setCheckEmail(false);
              setMode("sign-in");
              setPassword("");
            }}
            className="text-sm font-medium text-accent-primary hover:opacity-80 transition-opacity"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            Back to sign in
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-6 bg-[var(--color-bg-primary)]">
      <div className="max-w-md w-full space-y-8">
        {/* Header */}
        <div className="text-center space-y-2">
          <h1 className="font-[family-name:var(--font-display)] text-4xl font-semibold text-accent-primary">
            Welcome to Trellis
          </h1>
          <p className="text-text-secondary text-lg">
            Sign in to grow your AI team.
          </p>
        </div>

        {/* Card */}
        <div className="bg-bg-elevated rounded-xl border border-border-subtle p-8 space-y-6">
          {/* Error */}
          {error && (
            <div className="rounded-lg bg-[#C45D3E]/10 border border-[#C45D3E]/20 px-4 py-3 text-sm text-[#C45D3E]">
              {error}
            </div>
          )}

          {/* Email/password form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <label
                htmlFor="email"
                className="block text-sm font-medium text-text-primary"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className="w-full rounded-lg border border-border-subtle bg-[var(--color-bg-primary)] px-4 py-2.5 text-text-primary placeholder:text-text-secondary/50 focus:outline-none focus:ring-2 focus:ring-accent-primary/20 focus:border-accent-primary transition-colors"
                style={{ transitionDuration: "var(--duration-micro)" }}
                placeholder="you@example.com"
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor="password"
                className="block text-sm font-medium text-text-primary"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
                minLength={6}
                className="w-full rounded-lg border border-border-subtle bg-[var(--color-bg-primary)] px-4 py-2.5 text-text-primary placeholder:text-text-secondary/50 focus:outline-none focus:ring-2 focus:ring-accent-primary/20 focus:border-accent-primary transition-colors"
                style={{ transitionDuration: "var(--duration-micro)" }}
                placeholder="At least 6 characters"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-medium text-bg-primary transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              {loading
                ? "..."
                : mode === "sign-up"
                  ? "Create Account"
                  : "Sign In"}
            </button>
          </form>

          {/* Toggle mode */}
          <div className="text-center text-sm text-text-secondary">
            {mode === "sign-in" ? (
              <>
                Don&apos;t have an account?{" "}
                <button
                  onClick={() => {
                    setMode("sign-up");
                    setError(null);
                  }}
                  className="font-medium text-accent-primary hover:opacity-80 transition-opacity"
                  style={{ transitionDuration: "var(--duration-micro)" }}
                >
                  Sign up
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  onClick={() => {
                    setMode("sign-in");
                    setError(null);
                  }}
                  className="font-medium text-accent-primary hover:opacity-80 transition-opacity"
                  style={{ transitionDuration: "var(--duration-micro)" }}
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <p className="text-center text-xs text-text-secondary">
          Simple interactions, visibly sophisticated results.
        </p>
      </div>
    </main>
  );
}
