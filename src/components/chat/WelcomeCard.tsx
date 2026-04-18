"use client";

import { motion } from "framer-motion";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";

interface WelcomeCardProps {
  teamLeadName: string;
  teamLeadEmoji: string;
  onDismiss: () => void;
  onAddTeammate: () => void;
}

const SUGGESTED_ARCHETYPES = [
  { id: "researcher", label: "Researcher" },
  { id: "writer", label: "Writer" },
  { id: "analyst", label: "Analyst" },
] as const;

export function WelcomeCard({
  teamLeadName,
  teamLeadEmoji,
  onDismiss,
  onAddTeammate,
}: WelcomeCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.25, 0.1, 0.25, 1.0] }}
      className="flex flex-col items-center justify-center h-full min-h-[50vh]"
    >
      <div className="bg-bg-elevated rounded-2xl shadow-sm max-w-lg w-full p-8 space-y-6">
        {/* Top section: emoji + heading */}
        <div className="text-center space-y-2">
          <span className="text-5xl block">{teamLeadEmoji}</span>
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-semibold text-accent-primary">
            Your team lead {teamLeadName} is ready!
          </h2>
        </div>

        {/* Middle: description */}
        <p className="text-center text-text-secondary text-sm leading-relaxed">
          You can chat with {teamLeadName} about anything. For specialized work,
          add teammates who bring focused expertise.
        </p>

        {/* Archetype suggestion row */}
        <div className="flex gap-3">
          {SUGGESTED_ARCHETYPES.map(({ id, label }) => {
            const archetype = ARCHETYPES[id];
            if (!archetype) return null;
            return (
              <div
                key={id}
                className="flex-1 rounded-xl border-2 bg-bg-surface p-3 text-center space-y-1"
                style={{ borderColor: archetype.color }}
              >
                <span className="text-2xl block">{archetype.emoji}</span>
                <p
                  className="text-xs font-semibold"
                  style={{ color: archetype.color }}
                >
                  {label}
                </p>
                <p className="text-[11px] text-text-secondary leading-snug">
                  {archetype.description}
                </p>
              </div>
            );
          })}
        </div>

        {/* CTA */}
        <div className="flex flex-col items-center gap-2 pt-1">
          <button
            onClick={onAddTeammate}
            className="w-full rounded-xl bg-accent-primary text-white py-2.5 px-6 text-sm font-medium hover:opacity-90 transition-opacity"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            Add your first teammate
          </button>
          <button
            onClick={onDismiss}
            className="text-text-secondary text-xs hover:text-text-primary transition-colors"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            I'll explore on my own
          </button>
        </div>
      </div>
    </motion.div>
  );
}
