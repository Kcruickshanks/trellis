"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";
import type { AgentTemplate } from "@/lib/shared-types/team";

interface AgentDetailPanelProps {
  agent: AgentTemplate | null;
  onClose: () => void;
}

export function AgentDetailPanel({ agent, onClose }: AgentDetailPanelProps) {
  const [promptExpanded, setPromptExpanded] = useState(false);

  const archetype = agent?.archetype ? ARCHETYPES[agent.archetype] : null;
  const color = archetype?.color ?? "#A3B18A";
  const emoji = agent?.avatarEmoji ?? archetype?.emoji ?? "✦";

  return (
    <AnimatePresence>
      {agent && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[2px]"
            onClick={onClose}
          />

          {/* Panel */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 300 }}
            className="fixed right-0 top-0 z-50 flex h-full w-full max-w-[440px] flex-col overflow-hidden bg-[var(--color-bg-primary)] shadow-2xl"
          >
            {/* Panel Header */}
            <div
              className="relative flex flex-col items-center pb-8 pt-10 text-center"
              style={{ backgroundColor: color }}
            >
              <button
                onClick={onClose}
                className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white/80 transition-colors hover:bg-white/30 hover:text-white"
              >
                ✕
              </button>
              <div className="mb-3 text-[56px] leading-none">{emoji}</div>
              <div className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                {agent.name}
              </div>
              {archetype && (
                <div className="mt-1.5 text-[11px] uppercase tracking-[0.2em] text-white/70">
                  {archetype.name}
                </div>
              )}
              <div className="mt-2 rounded-full bg-white/20 px-3 py-1 text-[11px] font-medium text-white">
                {agent.role}
              </div>
            </div>

            {/* Panel Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {/* Domain */}
              {agent.domain && (
                <Section label="Domain" color={color}>
                  <p className="text-sm leading-relaxed text-[var(--color-text-primary)]">
                    {agent.domain}
                  </p>
                </Section>
              )}

              {/* Personality */}
              {agent.personalitySummary && (
                <Section label="Personality" color={color}>
                  <p className="text-sm italic leading-relaxed text-[var(--color-text-secondary)]">
                    {agent.personalitySummary}
                  </p>
                </Section>
              )}

              {/* Archetype work pattern */}
              {archetype && (
                <Section label="How They Work" color={color}>
                  <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">
                    {archetype.workPattern}
                  </p>
                </Section>
              )}

              {/* Origin badge */}
              <Section label="Created Via" color={color}>
                <div
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium"
                  style={{ backgroundColor: `${color}15`, color }}
                >
                  {agent.id === "researcher" || agent.id === "writer" || agent.id === "reviewer"
                    ? "🌱 Default Template"
                    : "🎤 Interview"}
                </div>
              </Section>

              {/* System Prompt */}
              <Section label="System Prompt" color={color}>
                <button
                  onClick={() => setPromptExpanded((v) => !v)}
                  className="mb-2 flex items-center gap-2 text-[12px] font-medium transition-colors"
                  style={{ color }}
                >
                  <span>{promptExpanded ? "▼" : "▶"}</span>
                  {promptExpanded ? "Hide prompt" : "View full prompt"}
                </button>
                <AnimatePresence>
                  {promptExpanded && (
                    <motion.pre
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.25 }}
                      className="overflow-hidden rounded-xl bg-[var(--color-bg-surface)] p-4 font-[family-name:var(--font-mono)] text-[11px] leading-relaxed text-[var(--color-text-secondary)] whitespace-pre-wrap"
                    >
                      {agent.systemPrompt}
                    </motion.pre>
                  )}
                </AnimatePresence>
              </Section>
            </div>

            {/* Panel Footer */}
            <div className="border-t border-[var(--color-border-subtle)] p-4">
              <div className="text-center text-[11px] text-[var(--color-text-secondary)]">
                Level 1 · New Teammate
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function Section({
  label,
  color,
  children,
}: {
  label: string;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-6">
      <div
        className="mb-2 text-[10px] font-semibold uppercase tracking-[0.15em]"
        style={{ color }}
      >
        {label}
      </div>
      {children}
    </div>
  );
}
