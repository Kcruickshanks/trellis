"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useAnonymousId } from "@/hooks/useAnonymousId";
import { AgentCard } from "@/components/team/AgentCard";
import { AgentDetailPanel } from "@/components/team/AgentDetailPanel";
import type { AgentTemplate, TeamTemplate } from "@/lib/shared-types/team";

export default function TeamPage() {
  const anonymousId = useAnonymousId();
  const [team, setTeam] = useState<TeamTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedAgent, setSelectedAgent] = useState<AgentTemplate | null>(null);

  useEffect(() => {
    if (!anonymousId) return;
    fetch("/api/team", {
      headers: { "X-Anonymous-Id": anonymousId },
    })
      .then((r) => r.json())
      .then((data: { team: TeamTemplate }) => setTeam(data.team))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [anonymousId]);

  return (
    <div className="min-h-screen bg-[var(--color-bg-primary)]">
      {/* Header */}
      <header className="border-b border-[var(--color-border-subtle)] bg-[var(--color-accent-primary)] px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div className="flex items-center gap-4">
            <Link
              href="/chat"
              className="text-sm text-white/70 transition-colors hover:text-white"
            >
              ← Back to Chat
            </Link>
            <span className="font-[family-name:var(--font-display)] text-xl font-bold text-white">
              Your Team
            </span>
          </div>
          <Link
            href="/interview"
            className="rounded-lg bg-white/15 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/25"
          >
            + Add Teammate
          </Link>
        </div>
      </header>

      {/* Content */}
      <main className="mx-auto max-w-5xl px-6 py-10">
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <div className="text-[var(--color-text-secondary)]">Loading your team...</div>
          </div>
        ) : !team || team.agents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="mb-4 text-5xl">🌱</div>
            <div className="mb-2 font-[family-name:var(--font-display)] text-xl font-semibold text-[var(--color-text-primary)]">
              Your team is empty
            </div>
            <p className="mb-6 text-sm text-[var(--color-text-secondary)]">
              Create your first AI teammate through a guided interview.
            </p>
            <Link
              href="/interview"
              className="rounded-lg bg-[var(--color-accent-primary)] px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
            >
              Add Your First Teammate
            </Link>
          </div>
        ) : (
          <>
            {/* Team summary */}
            <div className="mb-8">
              <p className="text-sm text-[var(--color-text-secondary)]">
                {team.agents.length} teammate{team.agents.length !== 1 ? "s" : ""} on{" "}
                <span className="font-medium text-[var(--color-text-primary)]">{team.name}</span>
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
      />
    </div>
  );
}
