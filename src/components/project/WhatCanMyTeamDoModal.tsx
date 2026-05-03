"use client";

import { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

/**
 * Sprint 3 — onboarding accelerator modal for project homepages.
 *
 * Lists each team member with their archetype, role, domain, and 2-3 sample
 * task starters. Helps users (especially first-timers in a new project)
 * understand who can do what before sending the first chat.
 *
 * The sample tasks come from per-archetype templates so a fresh project still
 * has useful prompts even before the team has memory in this project.
 */

const ARCHETYPE_COLORS: Record<string, string> = {
  team_lead: "#B8860B",
  researcher: "#2B9EA4",
  writer: "#E0675A",
  analyst: "#7C5CBF",
  strategist: "#4A7C8F",
  engineer: "#2D7D4F",
  reviewer: "#3A8F6B",
};

const ARCHETYPE_TASKS: Record<string, string[]> = {
  team_lead: [
    "Coordinate the team on a multi-step task",
    "Hand off to a specialist on demand",
  ],
  researcher: [
    "Compare X and Y with sources",
    "What are the latest updates on Z?",
    "Research market sizing for [topic]",
  ],
  writer: [
    "Draft a 200-word post about [topic]",
    "Rewrite this email for [audience]",
    "Write a launch announcement for [product]",
  ],
  analyst: [
    "Validate this calculation",
    "What does this trend suggest?",
    "Build a quick comparison table",
  ],
  strategist: [
    "Recommend a positioning angle for [product]",
    "What's the strongest framing here?",
  ],
  engineer: [
    "Sketch the technical approach for [feature]",
    "Compare these two architecture options",
  ],
  reviewer: [
    "Audit this work for clarity + accuracy",
    "Find weak spots in this argument",
  ],
};

const ARCHETYPE_LABELS: Record<string, string> = {
  team_lead: "Team Lead",
  researcher: "Researcher",
  writer: "Writer",
  analyst: "Analyst",
  strategist: "Strategist",
  engineer: "Engineer",
  reviewer: "Reviewer",
};

export interface CapabilitiesAgent {
  id: string;
  name: string;
  role: string;
  archetype?: string;
  avatarEmoji?: string;
  domain?: string;
  isTeamLead?: boolean;
}

interface WhatCanMyTeamDoModalProps {
  open: boolean;
  agents: CapabilitiesAgent[];
  onClose: () => void;
}

export function WhatCanMyTeamDoModal({
  open,
  agents,
  onClose,
}: WhatCanMyTeamDoModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <motion.div
            className="absolute inset-0 bg-black/30 backdrop-blur-sm"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
          <motion.div
            role="dialog"
            aria-label="What can my team do here?"
            className="relative z-10 w-full max-w-[560px] max-h-[80vh] flex flex-col rounded-2xl bg-bg-elevated shadow-xl overflow-hidden"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
          >
            <div className="px-6 py-5 border-b border-border-subtle">
              <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-text-primary">
                What your team can do here
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                Same team, adapted to this project&apos;s context.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
              {agents.length === 0 && (
                <p className="text-sm text-text-secondary">
                  No teammates yet. Add a specialist to get started.
                </p>
              )}
              {agents.map((agent) => (
                <AgentRow key={agent.id} agent={agent} />
              ))}
            </div>

            <div className="px-6 py-4 border-t border-border-subtle flex justify-end">
              <button
                onClick={onClose}
                className="rounded-lg bg-accent-primary px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                Got it
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function AgentRow({ agent }: { agent: CapabilitiesAgent }) {
  const archetype = agent.archetype ?? "";
  const color = ARCHETYPE_COLORS[archetype] ?? "#7D7168";
  const archetypeLabel = ARCHETYPE_LABELS[archetype] ?? archetype;
  const tasks = ARCHETYPE_TASKS[archetype] ?? [];

  return (
    <div>
      <div className="flex items-center gap-3 mb-2">
        <span
          aria-hidden
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-base"
          style={{ backgroundColor: color }}
        >
          {agent.avatarEmoji ?? "🌿"}
        </span>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-[15px] font-medium text-text-primary">
              {agent.name}
            </span>
            <span
              className="text-[10px] font-semibold uppercase tracking-[0.08em] rounded-full px-1.5 py-0.5"
              style={{ backgroundColor: `${color}15`, color }}
            >
              {archetypeLabel}
            </span>
          </div>
          {agent.domain && (
            <div className="text-[12px] text-text-secondary truncate">
              {agent.domain}
            </div>
          )}
        </div>
      </div>
      {tasks.length > 0 && (
        <ul className="space-y-1 ml-12">
          {tasks.map((task, i) => (
            <li
              key={`${agent.id}-task-${i}`}
              className="text-[12px] text-text-secondary leading-relaxed before:content-['·'] before:mr-2 before:text-text-secondary/50"
            >
              {task}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
