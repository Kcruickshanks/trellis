"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SkeletonLine, SkeletonCircle } from "@/components/ui/Skeleton";

interface AgentItem {
  id: string;
  name: string;
  role: string;
  archetype: string;
  avatarEmoji: string;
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

export function TeamList() {
  const [agents, setAgents] = useState<AgentItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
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
    }
    load();
  }, []);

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
    <div className="flex flex-col gap-px">
      {agents.map((agent) => {
        const color = ARCHETYPE_COLORS[agent.archetype] ?? "#7D7168";
        return (
          <div
            key={agent.id}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-bg-surface transition-colors"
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
          </div>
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
  );
}
