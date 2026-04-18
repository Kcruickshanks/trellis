"use client";

import { motion } from "framer-motion";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";
import { InterviewProgress } from "./InterviewProgress";
import { PcpLearningIndicator } from "./PcpLearningIndicator";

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
  isTeamLead?: boolean;
  learnedSections?: Set<string>;
}

export function LiveCardPreview({
  data,
  phase,
  finalized,
  isTeamLead = false,
  learnedSections,
}: LiveCardPreviewProps) {
  const archetype = data.archetype ? ARCHETYPES[data.archetype] : null;
  const color = archetype?.color ?? (isTeamLead ? "#1B4332" : "#D4CBC0");
  const emoji = data.avatarEmoji ?? archetype?.emoji ?? (isTeamLead ? "🌿" : "?");

  return (
    <div className="flex h-full flex-col items-center justify-between py-8 px-6">
      <div className="flex flex-col items-center">
        {/* The Trading Card */}
        <motion.div
          className="w-[240px] overflow-hidden rounded-2xl border-2 bg-bg-elevated"
          style={{ borderColor: color }}
          animate={{
            boxShadow: finalized
              ? `0 12px 40px ${color}50, 0 4px 12px rgba(0,0,0,0.08)`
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
            {/* Finalization glow ring */}
            {finalized && (
              <motion.div
                className="pointer-events-none absolute inset-0"
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.6, 0] }}
                transition={{ duration: 1.5, ease: "easeOut" }}
                style={{
                  background: `radial-gradient(circle at 50% 50%, ${color}40 0%, transparent 70%)`,
                }}
              />
            )}
            <motion.div
              className="mb-2 text-[40px]"
              key={emoji}
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{
                scale: finalized ? [1, 1.2, 1] : 1,
                opacity: 1,
              }}
              transition={{
                duration: finalized ? 0.6 : 0.3,
                ease: "easeOut",
              }}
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
            {isTeamLead && !archetype && (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.1 }}
                className="mt-1 text-[11px] uppercase tracking-widest text-white/80"
              >
                Team Lead
              </motion.div>
            )}
          </motion.div>

          {/* Card Body */}
          <div className="p-5">
            <div className="mb-1 text-[12px] uppercase tracking-wide text-[var(--color-text-secondary)]">
              {isTeamLead ? "Role" : "Domain"}
            </div>
            <motion.div
              className="mb-4 text-[13px] text-[var(--color-text-primary)]"
              animate={{ opacity: data.domain ? 1 : 0.4 }}
            >
              {data.domain ?? (isTeamLead ? "Your AI team coordinator" : "Awaiting your input...")}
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
              {finalized ? "Ready" : "New"}
            </div>
          </div>
        </motion.div>

        {/* Phase Progress */}
        <div className="mt-6 w-full max-w-[280px]">
          <InterviewProgress phase={phase} isTeamLead={isTeamLead} color={color} />
        </div>

        {/* PCP Learning Indicator — only during team lead interview */}
        {isTeamLead && learnedSections && (
          <PcpLearningIndicator learnedSections={learnedSections} color={color} />
        )}
      </div>

      {/* Bottom hint */}
      <div className="mt-4 text-center">
        {finalized ? (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.3 }}
            className="text-[12px] font-medium"
            style={{ color }}
          >
            All set — heading to chat!
          </motion.div>
        ) : (
          <div className="text-[11px] text-[var(--color-text-secondary)] opacity-60">
            {isTeamLead ? "Your answers shape how your team works" : "Your answers shape this agent"}
          </div>
        )}
      </div>
    </div>
  );
}
