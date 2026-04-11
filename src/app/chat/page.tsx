"use client";

import { Suspense, useState, useCallback, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { SidebarLayout } from "@/components/sidebar/SidebarLayout";
import { useWorkspaceStore } from "@/stores/workspace-store";

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[var(--color-bg-primary)]">
          <p className="font-[family-name:var(--font-display)] text-2xl font-semibold text-accent-primary animate-pulse">
            Trellis
          </p>
        </div>
      }
    >
      <ChatContent />
    </Suspense>
  );
}

function ChatContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);

  // Conversation ID from URL (?id=xxx) or from the ?conversation= param (returning from interview)
  const urlConvId = searchParams.get("id") ?? searchParams.get("conversation") ?? null;
  const [conversationId, setConversationId] = useState<string | null>(urlConvId);
  const [onboardingResolved, setOnboardingResolved] = useState(false);
  const onboardingCheckedRef = useRef(false);

  // Sync conversationId when URL changes (e.g., sidebar click)
  useEffect(() => {
    setConversationId(urlConvId);
  }, [urlConvId]);

  // First-login detection: redirect to team lead interview if no team lead exists yet.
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

  const handleConversationCreated = useCallback(
    (id: string) => {
      setConversationId(id);
      // Update URL without full navigation so sidebar stays in sync
      window.history.replaceState(null, "", `/chat?id=${id}`);
    },
    [],
  );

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
    <SidebarLayout>
      <div className="h-full flex flex-col">
        <ChatPanel
          conversationId={conversationId}
          onConversationCreated={handleConversationCreated}
          projectId={activeProjectId ?? undefined}
        />
      </div>
    </SidebarLayout>
  );
}
