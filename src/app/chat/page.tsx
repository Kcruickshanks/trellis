"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { ConversationSwitcher } from "@/components/chat/ConversationSwitcher";
import { createAuthBrowserClient } from "@/lib/supabase/client";

export default function ChatPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Restore conversation if returning from interview (e.g., after creating a new agent)
  const initialConversationId = searchParams.get("conversation") ?? null;
  const [conversationId, setConversationId] = useState<string | null>(initialConversationId);
  const [onboardingResolved, setOnboardingResolved] = useState(false);
  const onboardingCheckedRef = useRef(false);

  // First-login detection: redirect to team lead interview if no team lead exists yet.
  // Chat UI is hidden until this check completes to avoid a 3-5s flash before redirect.
  useEffect(() => {
    if (onboardingCheckedRef.current) return;
    onboardingCheckedRef.current = true;

    fetch("/api/team/has-team-lead")
      .then(async (res) => {
        if (!res.ok) {
          setOnboardingResolved(true);
          return;
        }
        const data = (await res.json()) as { hasTeamLead?: boolean };
        if (data.hasTeamLead === false) {
          router.replace("/interview?type=team_lead");
        } else {
          setOnboardingResolved(true);
        }
      })
      .catch(() => {
        setOnboardingResolved(true);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNewChat = useCallback(() => {
    setConversationId(null);
  }, []);

  const handleDelete = useCallback((deletedId: string) => {
    if (conversationId === deletedId) {
      setConversationId(null);
    }
  }, [conversationId]);

  const handleConversationCreated = useCallback((id: string) => {
    setConversationId(id);
  }, []);

  // Show loading state until onboarding check completes (avoids flash before redirect)
  if (!onboardingResolved) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--color-bg-primary)]">
        <p className="font-[family-name:var(--font-display)] text-2xl font-semibold text-accent-primary animate-pulse">
          Trellis
        </p>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col">
      <header className="shrink-0 border-b border-border-subtle bg-bg-elevated/50 px-6 py-4">
        <div className="mx-auto max-w-3xl flex items-center justify-between">
          <a
            href="/"
            className="font-[family-name:var(--font-display)] text-xl font-semibold text-accent-primary
                       hover:opacity-80 transition-opacity"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            Trellis
          </a>

          <div className="flex items-center gap-3">
            <ConversationSwitcher
              currentConversationId={conversationId}
              onSelect={setConversationId}
              onNewChat={handleNewChat}
              onDelete={handleDelete}
            />
            <Link
              href="/team"
              className="rounded-lg border border-[var(--color-accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--color-accent-primary)] transition-opacity hover:opacity-70"
            >
              My Team
            </Link>
            <Link
              href="/interview"
              className="rounded-lg bg-[var(--color-accent-primary)] px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
            >
              + Add Teammate
            </Link>
            <button
              onClick={async () => {
                const supabase = createAuthBrowserClient();
                await supabase.auth.signOut();
                router.push("/login");
              }}
              className="text-xs text-text-secondary hover:text-text-primary transition-opacity"
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 min-h-0">
        <ChatPanel
          conversationId={conversationId}
          onConversationCreated={handleConversationCreated}
        />
      </div>
    </div>
  );
}
