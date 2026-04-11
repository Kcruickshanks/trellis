"use client";

import { motion } from "framer-motion";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";

interface CardData {
  name?: string;
  archetype?: string;
  avatarEmoji?: string;
  personalitySummary?: string;
  domain?: string;
}

interface LiveCardPreviewProps {
  data: CardData;
  phase: string;
  finalized: boolean;
}

export function LiveCardPreview({
  data,
  phase,
  finalized,
}: LiveCardPreviewProps) {
  const archetype = data.archetype ? ARCHETYPES[data.archetype] : null;
  const color = archetype?.color ?? "#D4CBC0";
  const emoji = data.avatarEmoji ?? archetype?.emoji ?? "?";

  const phases = ["purpose", "identity", "personality", "confirm", "finalizing"];
  const currentPhaseIndex = phases.indexOf(phase);

  return (
    <div className="flex flex-col items-center justify-center p-8">
      {/* The Trading Card */}
      <motion.div
        className="w-[240px] overflow-hidden rounded-2xl border-2 bg-bg-elevated"
        style={{ borderColor: color }}
        animate={{
          boxShadow: finalized
            ? `0 8px 32px ${color}40, 0 2px 8px rgba(0,0,0,0.06)`
            : `0 4px 16px ${color}20, 0 2px 8px rgba(0,0,0,0.04)`,
          scale: phase === "finalizing" && !finalized ? [1, 1.02, 1] : 1,
        }}
        transition={{
          boxShadow: { duration: 0.6, ease: "easeOut" },
          scale: {
            duration: 2,
            repeat: phase === "finalizing" && !finalized ? Infinity : 0,
            ease: "easeInOut",
          },
        }}
      >
        {/* Card Header */}
        <motion.div
          className="relative px-5 py-6 text-center"
          animate={{ backgroundColor: color }}
          transition={{ duration: 0.4, ease: "easeOut" }}
        >
          <motion.div
            className="mb-2 text-[40px]"
            key={emoji}
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
          >
            {emoji}
          </motion.div>
          <motion.div
            className="font-[family-name:var(--font-display)] text-xl font-bold text-white"
            animate={{ opacity: data.name ? 1 : 0.4 }}
            transition={{ duration: 0.3 }}
          >
            {data.name ?? "..."}
          </motion.div>
          {archetype && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.1 }}
              className="mt-1 text-[11px] uppercase tracking-widest text-white/80"
            >
              {archetype.name}
            </motion.div>
          )}
        </motion.div>

        {/* Card Body */}
        <div className="p-5">
          <div className="mb-1 text-[12px] uppercase tracking-wide text-[var(--color-text-secondary)]">
            Domain
          </div>
          <motion.div
            className="mb-4 text-[13px] text-[var(--color-text-primary)]"
            animate={{ opacity: data.domain ? 1 : 0.4 }}
          >
            {data.domain ?? "Awaiting your input..."}
          </motion.div>

          <div className="mb-1 text-[12px] uppercase tracking-wide text-[var(--color-text-secondary)]">
            Personality
          </div>
          <motion.div
            className="text-[13px]"
            animate={{
              opacity: data.personalitySummary ? 1 : 0.4,
              color: data.personalitySummary
                ? "var(--color-text-primary)"
                : "var(--color-text-secondary)",
            }}
            style={{ fontStyle: data.personalitySummary ? "normal" : "italic" }}
          >
            {data.personalitySummary ?? "Awaiting your input..."}
          </motion.div>
        </div>

        {/* Card Footer */}
        <div className="flex items-center justify-between border-t border-[var(--color-border-subtle)] px-5 py-3">
          <div className="text-[11px] text-[var(--color-text-secondary)]">
            Lvl 1
          </div>
          <div className="text-[11px] text-[var(--color-text-secondary)]">
            New
          </div>
        </div>
      </motion.div>

      {/* Phase Progress Dots */}
      <div className="mt-6 flex items-center gap-2">
        {phases.map((p, i) => (
          <motion.div
            key={p}
            className="h-2 w-2 rounded-full"
            animate={{
              backgroundColor:
                i <= currentPhaseIndex ? color : "var(--color-border-subtle)",
            }}
            transition={{ duration: 0.3 }}
          />
        ))}
      </div>
      <div className="mt-2 text-[11px] text-[var(--color-text-secondary)]">
        {phase === "purpose" && "Tell me what you need..."}
        {phase === "identity" && "Choosing identity..."}
        {phase === "personality" && "Defining personality..."}
        {phase === "confirm" && "Review & confirm"}
        {phase === "deep" && "Fine-tuning..."}
        {phase === "finalizing" && "Creating your teammate..."}
      </div>
    </div>
  );
}
