"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createAuthBrowserClient } from "@/lib/supabase/client";

interface UserAreaProps {
  collapsed?: boolean;
}

export function UserArea({ collapsed }: UserAreaProps) {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [realName, setRealName] = useState<string | null>(null);

  useEffect(() => {
    async function loadUser() {
      const supabase = createAuthBrowserClient();
      const { data } = await supabase.auth.getUser();
      setEmail(data.user?.email ?? null);

      // Fetch display_name from the users table
      if (data.user) {
        try {
          const res = await fetch("/api/user/profile");
          if (res.ok) {
            const profile = await res.json() as { displayName?: string };
            if (profile.displayName) setRealName(profile.displayName);
          }
        } catch { /* fall back to email */ }
      }
    }
    loadUser();
  }, []);

  async function handleSignOut() {
    const supabase = createAuthBrowserClient();
    await supabase.auth.signOut();
    router.push("/login");
  }

  const initials = realName
    ? realName.slice(0, 2).toUpperCase()
    : email
      ? email.split("@")[0].slice(0, 2).toUpperCase()
      : "??";

  const displayName = realName ?? (email
    ? email.split("@")[0]
    : "User");

  if (collapsed) {
    return (
      <button
        onClick={handleSignOut}
        className="w-[30px] h-[30px] rounded-full bg-accent-soft flex items-center justify-center"
        title={`${displayName} — Sign out`}
      >
        <span className="text-white text-[11px] font-semibold">{initials}</span>
      </button>
    );
  }

  return (
    <div className="border-t border-border-subtle px-3.5 py-2.5 flex items-center gap-2.5">
      <div className="w-[30px] h-[30px] rounded-full bg-accent-soft flex items-center justify-center shrink-0">
        <span className="text-white text-[11px] font-semibold">{initials}</span>
      </div>
      <div className="min-w-0">
        <div className="text-xs font-medium text-text-primary truncate">
          {displayName}
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/settings"
            className="text-[10px] text-text-secondary hover:text-text-primary transition-colors"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            Settings
          </Link>
          <span className="text-[10px] text-text-secondary/40">&#183;</span>
          <button
            onClick={handleSignOut}
            className="text-[10px] text-text-secondary hover:text-text-primary transition-colors"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
