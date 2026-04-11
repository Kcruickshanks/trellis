"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SkeletonLine, SkeletonCircle } from "@/components/ui/Skeleton";
import { useWorkspaceStore } from "@/stores/workspace-store";

interface AgentItem {
  id: string;
  name: string;
  role: string;
  archetype: string;
  avatarEmoji: string;
  domain?: string;
  personalitySummary?: string;
}

const ARCHETYPE_COLORS: Record<string, string> = {
  team_lead: "#B8860B",
  researcher: "#2B9EA4",
  writer: "#E0675A",
  analyst: "#7C5CBF",
  strategist: "#4A7C8F",
  engineer: "#2D7D4F",
  reviewer: "#3A8F6B",
};

const ARCHETYPE_NAMES: Record<string, string> = {
  team_lead: "Team Lead",
  researcher: "Researcher",
  writer: "Writer",
  analyst: "Analyst",
  strategist: "Strategist",
  engineer: "Engineer",
  reviewer: "Reviewer",
};

export function TeamList() {
  const [agents, setAgents] = useState<AgentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [popoverAgent, setPopoverAgent] = useState<AgentItem | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const popoverRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const teamVersion = useWorkspaceStore((s) => s.teamVersion);

  const fetchAgents = useCallback(async () => {
    try {
      const res = await fetch("/api/team");
      if (!res.ok) return;
      const data = await res.json();
      const teamAgents = (data.team?.agents ?? []) as AgentItem[];
      setAgents(teamAgents);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAgents();
  }, [fetchAgents, teamVersion]);

  // Close popover on click outside
  useEffect(() => {
    if (!popoverAgent) return;
    function handleClick(e: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverAgent(null);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [popoverAgent]);

  function handleAgentClick(agent: AgentItem, e: React.MouseEvent) {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setPopoverPos({ top: rect.top, left: rect.right + 8 });
    setPopoverAgent((prev) => (prev?.id === agent.id ? null : agent));
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-2 px-2 py-1">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-2">
            <SkeletonCircle className="w-[22px] h-[22px]" />
            <SkeletonLine className="h-3 w-[60%]" />
          </div>
        ))}
      </div>
    );
  }

  if (agents.length === 0) {
    return (
      <p className="px-2 py-1.5 text-[11px] text-text-secondary">
        No agents yet
      </p>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-px">
        {agents.map((agent) => {
          const color = ARCHETYPE_COLORS[agent.archetype] ?? "#7D7168";
          const isActive = popoverAgent?.id === agent.id;
          return (
            <button
              key={agent.id}
              onClick={(e) => handleAgentClick(agent, e)}
              className={`flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors text-left w-full ${
                isActive ? "bg-bg-surface" : "hover:bg-bg-surface"
              }`}
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              <div
                className="w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0"
                style={{ backgroundColor: color }}
              >
                <span className="text-[11px]">{agent.avatarEmoji}</span>
              </div>
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-xs font-medium text-text-primary truncate">
                  {agent.name}
                </span>
                <span className="text-[10px] text-text-secondary shrink-0">
                  {agent.role === "Team Lead" ? "Lead" : agent.role}
                </span>
              </div>
            </button>
          );
        })}
        <Link
          href="/team"
          className="px-2 py-1 text-[11px] text-text-secondary hover:text-text-primary transition-colors"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          View full team →
        </Link>
      </div>

      {/* Agent summary popover */}
      {popoverAgent && (
        <div
          ref={popoverRef}
          className="fixed z-[60] animate-[fade-in_150ms_ease]"
          style={{ top: popoverPos.top, left: popoverPos.left }}
        >
          <AgentPopover
            agent={popoverAgent}
            color={ARCHETYPE_COLORS[popoverAgent.archetype] ?? "#7D7168"}
            onViewDetails={() => {
              setPopoverAgent(null);
              router.push(`/team?agent=${popoverAgent.id}`);
            }}
          />
        </div>
      )}
    </>
  );
}

function AgentPopover({
  agent,
  color,
  onViewDetails,
}: {
  agent: AgentItem;
  color: string;
  onViewDetails: () => void;
}) {
  const archetypeName = ARCHETYPE_NAMES[agent.archetype] ?? agent.archetype;

  return (
    <div
      className="w-[260px] rounded-xl border border-border-subtle bg-bg-elevated shadow-lg overflow-hidden"
      style={{ boxShadow: `0 8px 32px rgba(0,0,0,0.08), 0 0 0 1px ${color}15` }}
    >
      {/* Color bar */}
      <div className="h-1.5" style={{ backgroundColor: color }} />

      <div className="p-4">
        {/* Identity */}
        <div className="flex items-start gap-3 mb-3">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
            style={{ backgroundColor: color }}
          >
            <span className="text-lg">{agent.avatarEmoji}</span>
          </div>
          <div className="min-w-0">
            <div className="font-[family-name:var(--font-display)] text-base font-semibold text-text-primary truncate">
              {agent.name}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                style={{ backgroundColor: `${color}15`, color }}
              >
                {archetypeName}
              </span>
              <span className="text-[11px] text-text-secondary">{agent.role}</span>
            </div>
          </div>
        </div>

        {/* Domain */}
        {agent.domain && (
          <p className="text-[12px] text-text-secondary leading-relaxed mb-2">
            {agent.domain}
          </p>
        )}

        {/* Personality */}
        {agent.personalitySummary && (
          <p className="text-[12px] italic text-text-secondary leading-relaxed mb-3">
            &ldquo;{agent.personalitySummary}&rdquo;
          </p>
        )}

        {/* CTA */}
        <button
          onClick={onViewDetails}
          className="w-full rounded-lg py-2 text-[12px] font-medium text-center transition-opacity hover:opacity-80"
          style={{ backgroundColor: `${color}12`, color }}
        >
          View full profile →
        </button>
      </div>
    </div>
  );
}
