"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { AgentCard } from "@/components/team/AgentCard";
import { AgentDetailPanel } from "@/components/team/AgentDetailPanel";
import { SidebarLayout } from "@/components/sidebar/SidebarLayout";
import { SkeletonCard } from "@/components/ui/Skeleton";
import type { AgentTemplate, TeamTemplate } from "@/lib/shared-types/team";

export default function TeamPage() {
  const [team, setTeam] = useState<TeamTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedAgent, setSelectedAgent] = useState<AgentTemplate | null>(null);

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
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [selectedAgent]);

  useEffect(() => {
    fetchTeam();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <SidebarLayout>
      <div className="min-h-full bg-bg-primary">
        {/* Page title */}
        <div className="border-b border-border-subtle px-6 py-4">
          <h1 className="font-[family-name:var(--font-display)] text-xl font-bold text-text-primary">
            Your Team
          </h1>
        </div>

        {/* Content */}
        <main className="px-6 py-8">
          {loading ? (
            <div className="flex flex-wrap gap-5">
              {[1, 2, 3].map((i) => (
                <SkeletonCard key={i} />
              ))}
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
              {/* Team summary */}
              <div className="mb-8">
                <p className="text-sm text-text-secondary">
                  {team.agents.length} teammate{team.agents.length !== 1 ? "s" : ""} on{" "}
                  <span className="font-medium text-text-primary">{team.name}</span>
                </p>
              </div>

              {/* Card grid */}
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

        {/* Detail panel */}
        <AgentDetailPanel
          agent={selectedAgent}
          onClose={() => setSelectedAgent(null)}
          onAgentUpdated={fetchTeam}
          onAgentDeleted={() => { setSelectedAgent(null); fetchTeam(); }}
        />
      </div>
    </SidebarLayout>
  );
}
