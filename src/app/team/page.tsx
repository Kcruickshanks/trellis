"use client";

import { Suspense, useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AgentCard } from "@/components/team/AgentCard";
import { AgentDetailInline } from "@/components/team/AgentDetailInline";
import { AgentDetailPanel } from "@/components/team/AgentDetailPanel";
import { SidebarLayout } from "@/components/sidebar/SidebarLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { useWorkspaceStore } from "@/stores/workspace-store";
import type { AgentTemplate, TeamTemplate } from "@/lib/shared-types/team";

export default function TeamPage() {
  return (
    <Suspense
      fallback={
        <SidebarLayout>
          <div className="min-h-full bg-bg-primary">
            <div className="border-b border-border-subtle px-6 py-4">
              <h1 className="font-[family-name:var(--font-display)] text-xl font-bold text-text-primary">
                Your Team
              </h1>
            </div>
            <main className="px-6 py-8">
              <div className="flex flex-wrap gap-5">
                {[1, 2, 3].map((i) => <SkeletonCard key={i} />)}
              </div>
            </main>
          </div>
        </SidebarLayout>
      }
    >
      <TeamContent />
    </Suspense>
  );
}

function TeamContent() {
  const searchParams = useSearchParams();
  const agentIdFromUrl = searchParams.get("agent");
  const bumpTeamVersion = useWorkspaceStore((s) => s.bumpTeamVersion);

  const [team, setTeam] = useState<TeamTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedAgent, setSelectedAgent] = useState<AgentTemplate | null>(null);
  const [editingAgent, setEditingAgent] = useState<AgentTemplate | null>(null);
  const deepLinkHandledRef = useRef(false);

  const fetchTeam = useCallback(() => {
    fetch("/api/team")
      .then((r) => r.json())
      .then((data: { team: TeamTemplate }) => {
        setTeam(data.team);
        // Refresh selection if a deep-link arrived or fresh data shifted things.
        if (selectedAgent) {
          const fresh = data.team.agents.find((a) => a.id === selectedAgent.id);
          setSelectedAgent(fresh ?? null);
        }
        if (agentIdFromUrl && !deepLinkHandledRef.current) {
          deepLinkHandledRef.current = true;
          const linked = data.team.agents.find((a) => a.id === agentIdFromUrl);
          if (linked) setSelectedAgent(linked);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAgent?.id, agentIdFromUrl]);

  useEffect(() => {
    fetchTeam();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleAgentUpdated() {
    fetchTeam();
    bumpTeamVersion();
  }

  function handleAgentDeleted() {
    setSelectedAgent(null);
    setEditingAgent(null);
    fetchTeam();
    bumpTeamVersion();
  }

  return (
    <SidebarLayout>
      <div className="flex min-h-full flex-col bg-bg-primary">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-border-subtle px-6 py-4">
          <div>
            <h1 className="font-[family-name:var(--font-display)] text-xl font-bold text-text-primary">
              Your Team
            </h1>
            {team && team.agents.length > 0 && (
              <p className="mt-1 text-xs text-text-secondary">
                <span className="font-medium text-text-primary">
                  {team.agents.length} teammate{team.agents.length !== 1 ? "s" : ""}
                </span>{" "}
                on <span className="font-medium text-text-primary">{team.name}</span>
                {" · "}
                <span
                  style={{
                    fontFamily: "var(--font-display)",
                    fontStyle: "italic",
                    color: "#6B8552",
                  }}
                >
                  growing as you work together
                </span>
              </p>
            )}
          </div>
          {team && team.agents.length > 0 && (
            <Link
              href="/interview"
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
            >
              <span style={{ fontWeight: 700, fontSize: "13px" }}>+</span> Add teammate
            </Link>
          )}
        </div>

        {/* Body */}
        {loading ? (
          <main className="px-6 py-8">
            <div className="flex flex-wrap gap-5">
              {[1, 2, 3].map((i) => <SkeletonCard key={i} />)}
            </div>
          </main>
        ) : !team || team.agents.length === 0 ? (
          <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
            <div className="mb-4 text-5xl">🌱</div>
            <div className="mb-2 font-[family-name:var(--font-display)] text-xl font-semibold text-text-primary">
              Your team is empty
            </div>
            <p className="mb-6 text-sm text-text-secondary">
              Create your first AI teammate through a guided interview.
            </p>
            <Link
              href="/interview"
              className="rounded-lg bg-accent-primary px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
            >
              Add Your First Teammate
            </Link>
          </main>
        ) : (
          <div
            className="grid flex-1 min-h-0"
            style={{ gridTemplateColumns: "minmax(0, 60%) minmax(0, 40%)" }}
          >
            {/* Left 60% — cards grid */}
            <div className="overflow-y-auto px-6 py-6">
              <div className="mb-3 text-[10.5px] font-semibold uppercase tracking-[0.10em] text-text-secondary">
                Lineup · {team.agents.length} teammate{team.agents.length !== 1 ? "s" : ""}
              </div>
              <div className="flex flex-wrap gap-5">
                {team.agents.map((agent, i) => (
                  <AgentCard
                    key={agent.id}
                    agent={agent}
                    index={i}
                    onClick={setSelectedAgent}
                    isSelected={selectedAgent?.id === agent.id}
                  />
                ))}
              </div>
            </div>

            {/* Right 40% — agent detail or empty state */}
            <div
              className="border-l border-border-subtle"
              style={{
                background: "var(--color-bg-surface)",
              }}
            >
              {selectedAgent ? (
                <AgentDetailInline
                  agent={selectedAgent}
                  onEdit={() => setEditingAgent(selectedAgent)}
                />
              ) : (
                <EmptyRightPane />
              )}
            </div>
          </div>
        )}

        {/* Edit modal — opens when an agent is being edited. AgentDetailPanel
            with initialEditing=true skips the slide-in and goes directly to
            the editor. */}
        <AgentDetailPanel
          agent={editingAgent}
          initialEditing
          onClose={() => setEditingAgent(null)}
          onAgentUpdated={() => {
            handleAgentUpdated();
            setEditingAgent(null);
          }}
          onAgentDeleted={handleAgentDeleted}
        />
      </div>
    </SidebarLayout>
  );
}

function EmptyRightPane() {
  return (
    <div className="flex h-full flex-col items-center justify-center px-8 py-24 text-center">
      <svg
        width="56"
        height="56"
        viewBox="0 0 40 40"
        aria-hidden="true"
        style={{ color: "#6B8552", marginBottom: "20px" }}
      >
        <path
          d="M8 30c2-12 12-22 24-22-2 12-12 22-24 22z"
          stroke="currentColor"
          strokeWidth="1.2"
          fill="rgba(163,177,138,0.28)"
          strokeLinejoin="round"
        />
        <path d="M9 29 L18 20" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
        <path d="M22 14 V 8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        <path
          d="M22 8c-1.5 0-2.5-1-2.5-2.5C20.5 5.5 21.5 6.5 22 8z"
          fill="currentColor"
        />
        <path
          d="M22 6c1.5 0 2.5-1 2.5-2.5C23.5 3.5 22.5 4.5 22 6z"
          fill="currentColor"
        />
      </svg>
      <p
        style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "14px",
          color: "var(--color-accent-primary)",
          marginBottom: "6px",
          lineHeight: 1.4,
        }}
      >
        Pick a teammate to see their profile.
      </p>
      <p className="text-xs text-text-secondary">
        Your team&apos;s shared memory lives on the{" "}
        <a
          href="/memory"
          className="underline-offset-2 hover:underline"
          style={{ color: "#6B8552" }}
        >
          Memory page
        </a>
        .
      </p>
    </div>
  );
}
