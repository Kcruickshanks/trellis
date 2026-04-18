"use client";

import { Suspense, useState, useCallback, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { InterviewChat } from "@/components/interview/InterviewChat";
import { LiveCardPreview } from "@/components/interview/LiveCardPreview";
import { ArchetypePicker } from "@/components/interview/ArchetypePicker";
import type { CardUpdateData } from "@/lib/agent-management/types";

export default function InterviewPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center bg-[var(--color-bg-primary)]">
          <div className="animate-pulse text-text-secondary">Loading interview...</div>
        </main>
      }
    >
      <InterviewContent />
    </Suspense>
  );
}

function InterviewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // `type=team_lead` triggers the shorter onboarding interview; default is regular agent creation
  const interviewType = searchParams.get("type") === "team_lead" ? "team_lead" : "agent";
  const isTeamLeadInterview = interviewType === "team_lead";
  // Context from chat (when user clicked "Create a new teammate" button) — pre-fills the interview
  const chatContext = searchParams.get("context") ?? "";
  // Full conversation ID to load complete history from
  const sourceConversationId = searchParams.get("sourceConversation") ?? "";
  // If the user came from a specific conversation, return them to it after agent creation
  const returnToConversation = searchParams.get("returnTo") ?? "";

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [cardData, setCardData] = useState<Partial<CardUpdateData>>({});
  const [phase, setPhase] = useState(isTeamLeadInterview ? "intro" : "purpose");
  const [showArchetypePicker, setShowArchetypePicker] = useState(false);
  const [finalized, setFinalized] = useState(false);
  const [teamLeadName, setTeamLeadName] = useState("Trellis");
  const [learnedSections, setLearnedSections] = useState<Set<string>>(new Set());

  // Start interview session on mount — ref guard prevents React Strict Mode double-fire
  const sessionStartedRef = useRef(false);
  useEffect(() => {
    if (sessionStartedRef.current) return;
    sessionStartedRef.current = true;
    setIsStarting(true);

    fetch("/api/interview/start", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ type: interviewType, sourceConversationId: sourceConversationId || undefined }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const text = await res.text();
          throw new Error(`Server error ${res.status}: ${text.slice(0, 100)}`);
        }
        return res.json() as Promise<{ sessionId?: string; chatHistory?: string }>;
      })
      .then((data) => {
        if (data.sessionId) {
          setSessionId(data.sessionId);
        }
        if (data.chatHistory) {
          setChatHistory(data.chatHistory);
        }
      })
      .catch((error) => {
        console.error("Failed to start interview:", error);
        setStartError(error instanceof Error ? error.message : "Failed to start interview");
      })
      .finally(() => {
        setIsStarting(false);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // For specialist interviews, fetch the team lead's name so the interview shows "Indy" not "Trellis"
  const teamLeadFetchedRef = useRef(false);
  useEffect(() => {
    if (isTeamLeadInterview || teamLeadFetchedRef.current) return;
    teamLeadFetchedRef.current = true;

    fetch("/api/team")
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        const lead = data.team?.agents?.find((a: { isTeamLead?: boolean }) => a.isTeamLead);
        if (lead?.name) setTeamLeadName(lead.name);
      })
      .catch(() => { /* keep default "Trellis" */ });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCardUpdate = useCallback((data: Partial<CardUpdateData>) => {
    setCardData((prev) => ({ ...prev, ...data }));
  }, []);

  const handlePhaseChange = useCallback((newPhase: string) => {
    setPhase(newPhase);
  }, []);

  const handleSectionLearned = useCallback((sectionKey: string) => {
    setLearnedSections((prev) => {
      const next = new Set(prev);
      next.add(sectionKey);
      return next;
    });
  }, []);

  const handleArchetypeSelect = useCallback((archetypeId: string) => {
    setCardData((prev) => ({ ...prev, archetype: archetypeId }));
    setShowArchetypePicker(false);
  }, []);

  const handleFinalized = useCallback(
    (resumeInfo?: { runId: string; conversationId: string }) => {
      setFinalized(true);
      // Backend already created the agent — navigate back after a brief delay.
      // If a workflow was stranded waiting for this archetype, tack on a
      // `resume` query param; the chat page uses it to show the ResumeBanner
      // and auto-dispatch the original task (bug 7).
      const conv = resumeInfo?.conversationId ?? returnToConversation;
      const base = conv ? `/chat?conversation=${conv}` : "/chat";
      const returnPath = resumeInfo ? `${base}&resume=${resumeInfo.runId}` : base;
      setTimeout(() => {
        router.push(returnPath);
      }, 2000);
    },
    [router, returnToConversation],
  );

  return (
    <div className="flex h-screen flex-col bg-[var(--color-bg-primary)]">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-[var(--color-border-subtle)] bg-[var(--color-accent-primary)] px-6 py-3">
        <div className="flex items-center gap-3">
          {!isTeamLeadInterview && (
            <button
              onClick={() => router.push("/chat")}
              className="text-sm text-white/70 transition-opacity hover:text-white"
            >
              ← Back to Team
            </button>
          )}
          <span className="font-[family-name:var(--font-display)] text-lg font-bold text-white">
            {isTeamLeadInterview ? "Meet Your Team Lead" : "Add Teammate"}
          </span>
        </div>
      </header>

      {/* Split Panel */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Interview Chat (60%) */}
        <div className="flex w-[60%] flex-col border-r border-[var(--color-border-subtle)]">
          {sessionId ? (
            <InterviewChat
              sessionId={sessionId}
              teamLeadName={teamLeadName}
              isTeamLeadInterview={isTeamLeadInterview}
              chatContext={chatContext}
              chatHistory={chatHistory}
              onCardUpdate={handleCardUpdate}
              onPhaseChange={handlePhaseChange}
              onFinalized={handleFinalized}
              onShowArchetypePicker={() => { if (!cardData.archetype) setShowArchetypePicker(true); }}
              onSectionLearned={handleSectionLearned}
            />
          ) : startError ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8">
              <div className="text-sm text-red-500">Failed to start interview</div>
              <div className="text-xs text-[var(--color-text-secondary)]">{startError}</div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center">
              <div className="text-[var(--color-text-secondary)]">
                {isStarting ? "Starting interview..." : "Preparing..."}
              </div>
            </div>
          )}
        </div>

        {/* Right: Live Card Preview (40%) */}
        <div className="flex w-[40%] flex-col bg-[var(--color-bg-elevated)]">
          <LiveCardPreview
            data={cardData}
            phase={phase}
            finalized={finalized}
            isTeamLead={isTeamLeadInterview}
            learnedSections={learnedSections}
          />
        </div>
      </div>

      {/* Archetype Picker Overlay — hidden for team lead interview (archetype is always strategist) */}
      {!isTeamLeadInterview && (
        <div className="border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]">
          <ArchetypePicker
            selectedArchetype={cardData.archetype ?? null}
            onSelect={handleArchetypeSelect}
            visible={showArchetypePicker}
          />
          {!showArchetypePicker && sessionId && (
            <div className="px-6 pb-2 text-center">
              <button
                onClick={() => setShowArchetypePicker(true)}
                className="text-[11px] text-[var(--color-text-secondary)] underline decoration-dotted transition-colors hover:text-[var(--color-accent-primary)]"
              >
                See all archetype options
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
