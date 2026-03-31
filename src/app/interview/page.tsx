"use client";

import { useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAnonymousId } from "@/hooks/useAnonymousId";
import { InterviewChat } from "@/components/interview/InterviewChat";
import { LiveCardPreview } from "@/components/interview/LiveCardPreview";
import { ArchetypePicker } from "@/components/interview/ArchetypePicker";
import type { CardUpdateData } from "@/lib/agent-management/types";

export default function InterviewPage() {
  const anonymousId = useAnonymousId();
  const router = useRouter();

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [cardData, setCardData] = useState<Partial<CardUpdateData>>({});
  const [phase, setPhase] = useState("purpose");
  const [showArchetypePicker, setShowArchetypePicker] = useState(false);
  const [finalized, setFinalized] = useState(false);

  // Start interview session on mount — runs once when anonymousId is available
  useEffect(() => {
    if (!anonymousId || sessionId || isStarting || startError) return;
    let cancelled = false;
    setIsStarting(true);

    fetch("/api/interview/start", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Anonymous-Id": anonymousId,
      },
      body: JSON.stringify({}),
    })
      .then(async (res) => {
        if (!res.ok) {
          const text = await res.text();
          throw new Error(`Server error ${res.status}: ${text.slice(0, 100)}`);
        }
        return res.json() as Promise<{ sessionId?: string }>;
      })
      .then((data) => {
        if (!cancelled && data.sessionId) {
          setSessionId(data.sessionId);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          console.error("Failed to start interview:", error);
          setStartError(error instanceof Error ? error.message : "Failed to start interview");
        }
      })
      .finally(() => {
        if (!cancelled) setIsStarting(false);
      });

    return () => { cancelled = true; };
  // Intentionally only depends on anonymousId — starts once when identity is ready
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anonymousId]);

  const handleCardUpdate = useCallback((data: Partial<CardUpdateData>) => {
    setCardData((prev) => ({ ...prev, ...data }));
  }, []);

  const handlePhaseChange = useCallback((newPhase: string) => {
    setPhase(newPhase);
  }, []);

  const handleArchetypeSelect = useCallback((archetypeId: string) => {
    setCardData((prev) => ({ ...prev, archetype: archetypeId }));
    setShowArchetypePicker(false);
  }, []);

  const handleFinalized = useCallback(async () => {
    if (!sessionId) return;
    setFinalized(true);

    try {
      await fetch(`/api/interview/${sessionId}/finalize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Anonymous-Id": anonymousId ?? "",
        },
      });
    } catch (error) {
      console.error("Failed to finalize:", error);
    }

    // Navigate back to chat after a brief delay to show the card animation
    setTimeout(() => {
      router.push("/chat");
    }, 2000);
  }, [sessionId, anonymousId, router]);

  if (!anonymousId) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--color-bg-primary)]">
        <div className="text-[var(--color-text-secondary)]">Loading...</div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-[var(--color-bg-primary)]">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-[var(--color-border-subtle)] bg-[var(--color-accent-primary)] px-6 py-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push("/chat")}
            className="text-sm text-white/70 transition-opacity hover:text-white"
          >
            ← Back to Team
          </button>
          <span className="font-[family-name:var(--font-display)] text-lg font-bold text-white">
            Add Teammate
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
              anonymousId={anonymousId}
              teamLeadName="Trellis"
              onCardUpdate={handleCardUpdate}
              onPhaseChange={handlePhaseChange}
              onFinalized={handleFinalized}
              onShowArchetypePicker={() => setShowArchetypePicker(true)}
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
          />
        </div>
      </div>

      {/* Archetype Picker Overlay */}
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
    </div>
  );
}
