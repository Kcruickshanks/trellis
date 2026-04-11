"use client";

import { Suspense, useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AgentCard } from "@/components/team/AgentCard";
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
  const deepLinkHandledRef = useRef(false);

  const fetchTeam = useCallback(() => {
    fetch("/api/team")
      .then((r) => r.json())
      .then((data: { team: TeamTemplate }) => {
        setTeam(data.team);
        // If an agent is selected, update it with fresh data
        if (selectedAgent) {
          const fresh = data.team.agents.find((a) => a.id === selectedAgent.id);
          setSelectedAgent(fresh ?? null);
        }
        // Handle deep-link: ?agent=<id> opens that agent's detail panel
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
    fetchTeam();
    bumpTeamVersion();
  }

  return (
    <SidebarLayout>
      <div className="min-h-full bg-bg-primary">
        <div className="border-b border-border-subtle px-6 py-4">
          <h1 className="font-[family-name:var(--font-display)] text-xl font-bold text-text-primary">
            Your Team
          </h1>
        </div>

        <main className="px-6 py-8">
          {loading ? (
            <div className="flex flex-wrap gap-5">
              {[1, 2, 3].map((i) => <SkeletonCard key={i} />)}
            </div>
          ) : !team || team.agents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center">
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
            </div>
          ) : (
            <>
              <div className="mb-8">
                <p className="text-sm text-text-secondary">
                  {team.agents.length} teammate{team.agents.length !== 1 ? "s" : ""} on{" "}
                  <span className="font-medium text-text-primary">{team.name}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-5">
                {team.agents.map((agent, i) => (
                  <AgentCard
                    key={agent.id}
                    agent={agent}
                    index={i}
                    onClick={setSelectedAgent}
                  />
                ))}
              </div>
            </>
          )}
        </main>

        <AgentDetailPanel
          agent={selectedAgent}
          onClose={() => setSelectedAgent(null)}
          onAgentUpdated={handleAgentUpdated}
          onAgentDeleted={handleAgentDeleted}
        />
      </div>
    </SidebarLayout>
  );
}
