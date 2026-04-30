"use client";

import { motion } from "framer-motion";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";
import type { AgentTemplate } from "@/lib/shared-types/team";

interface AgentCardProps {
  agent: AgentTemplate;
  index: number;
  onClick: (agent: AgentTemplate) => void;
  /**
   * memory-surfaces-atmospheric: rendered with a 2px archetype-color outer
   * ring + a subtle pip on the header band so the user can see which card
   * the team page right pane is showing.
   */
  isSelected?: boolean;
}

export function AgentCard({ agent, index, onClick, isSelected }: AgentCardProps) {
  const archetype = agent.archetype ? ARCHETYPES[agent.archetype] : null;
  const color = archetype?.color ?? "#A3B18A";
  const emoji = agent.avatarEmoji ?? archetype?.emoji ?? "✦";

  const baseShadow = `0 2px 8px ${color}18`;
  const selectedShadow = `0 0 0 2px var(--color-bg-primary), 0 0 0 4px ${color}, 0 12px 32px ${color}30`;

  return (
    <motion.button
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.07, ease: "easeOut" }}
      whileHover={isSelected ? undefined : { y: -6, transition: { duration: 0.2, ease: "easeOut" } }}
      onClick={() => onClick(agent)}
      className="group relative w-[220px] cursor-pointer overflow-hidden rounded-2xl border-2 bg-bg-elevated text-left shadow-sm"
      style={{
        borderColor: color,
        boxShadow: isSelected ? selectedShadow : baseShadow,
        transform: isSelected ? "translateY(-2px)" : undefined,
      }}
      onMouseEnter={(e) => {
        if (isSelected) return;
        (e.currentTarget as HTMLButtonElement).style.boxShadow = `0 12px 32px ${color}38, 0 2px 8px rgba(0,0,0,0.06)`;
      }}
      onMouseLeave={(e) => {
        if (isSelected) return;
        (e.currentTarget as HTMLButtonElement).style.boxShadow = baseShadow;
      }}
    >
      {/* Card Header */}
      <div
        className="relative flex flex-col items-center px-5 pb-5 pt-6"
        style={{ backgroundColor: color }}
      >
        {/* Selection pip — small white dot ringed in archetype color */}
        {isSelected && (
          <span
            aria-hidden="true"
            className="absolute right-2.5 top-2.5 h-1.5 w-1.5 rounded-full bg-white"
            style={{ boxShadow: `0 0 0 2px ${color}, 0 0 12px rgba(255,255,255,0.6)` }}
          />
        )}
        <div className="mb-2.5 text-[44px] leading-none">{emoji}</div>
        <div className="font-[family-name:var(--font-display)] text-[19px] font-bold leading-tight text-white">
          {agent.name}
        </div>
        {archetype && (
          <div className="mt-1 text-[10px] uppercase tracking-[0.15em] text-white/75">
            {archetype.name}
          </div>
        )}
      </div>

      {/* Card Body */}
      <div className="px-4 py-4">
        {agent.domain && (
          <div className="mb-3">
            <div
              className="mb-0.5 text-[10px] uppercase tracking-wider font-medium"
              style={{ color }}
            >
              Domain
            </div>
            <div className="text-[12px] leading-snug text-[var(--color-text-primary)] line-clamp-2">
              {agent.domain}
            </div>
          </div>
        )}
        <div>
          <div
            className="mb-0.5 text-[10px] uppercase tracking-wider font-medium"
            style={{ color }}
          >
            Personality
          </div>
          <div className="text-[12px] leading-snug text-[var(--color-text-secondary)] italic line-clamp-2">
            {agent.personalitySummary ?? "A capable specialist ready to help."}
          </div>
        </div>
      </div>

      {/* Card Footer */}
      <div
        className="flex items-center justify-between border-t px-4 py-2.5"
        style={{ borderColor: `${color}30` }}
      >
        <div className="text-[10px] text-[var(--color-text-secondary)]">Lvl 1</div>
        <div
          className="rounded-full px-2 py-0.5 text-[10px] font-medium"
          style={{ backgroundColor: `${color}15`, color }}
        >
          {agent.role}
        </div>
      </div>

      {/* Hover cue */}
      <div
        className="absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100 pointer-events-none"
        style={{
          background: `linear-gradient(135deg, ${color}06 0%, transparent 60%)`,
        }}
      />
    </motion.button>
  );
}
