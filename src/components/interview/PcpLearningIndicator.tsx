"use client";

import { motion, AnimatePresence } from "framer-motion";

/** PCP section keys that the interview can populate, with user-friendly labels */
const LEARNABLE_SECTIONS: Array<{ key: string; label: string }> = [
  { key: "identity", label: "Who you are" },
  { key: "goals_and_priorities", label: "Your goals" },
  { key: "domain_knowledge", label: "Your expertise" },
  { key: "operating_rhythms", label: "How you work" },
  { key: "dependencies", label: "What you rely on" },
  { key: "friction_points", label: "Pain points" },
  { key: "quality_standards", label: "Your standards" },
  { key: "delegation_boundaries", label: "Trust level" },
  { key: "communication_style", label: "Communication" },
];

interface PcpLearningIndicatorProps {
  /** Set of PCP section keys that have been populated during this interview */
  learnedSections: Set<string>;
  color: string;
}

export function PcpLearningIndicator({ learnedSections, color }: PcpLearningIndicatorProps) {
  const learnedCount = LEARNABLE_SECTIONS.filter((s) => learnedSections.has(s.key)).length;

  if (learnedCount === 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="mt-6 w-full max-w-[260px]"
    >
      <div className="mb-2.5 flex items-center gap-1.5">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="opacity-60">
          <path
            d="M7 1C3.686 1 1 3.686 1 7s2.686 6 6 6 6-2.686 6-6-2.686-6-6-6zm0 1a5 5 0 110 10A5 5 0 017 2z"
            fill="var(--color-text-secondary)"
          />
          <path d="M7 4v3l2 2" stroke="var(--color-text-secondary)" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
        <span className="text-[11px] font-medium text-[var(--color-text-secondary)]">
          Learning about you
        </span>
        <span className="ml-auto text-[10px] text-[var(--color-text-secondary)] opacity-60">
          {learnedCount}/{LEARNABLE_SECTIONS.length}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <AnimatePresence mode="popLayout">
          {LEARNABLE_SECTIONS.map((section) => {
            const isLearned = learnedSections.has(section.key);

            return (
              <motion.div
                key={section.key}
                layout
                initial={false}
                animate={{
                  opacity: isLearned ? 1 : 0.35,
                  scale: isLearned ? 1 : 0.95,
                }}
                transition={{ duration: 0.3, ease: "easeOut" }}
                className="rounded-full px-2.5 py-1 text-[10px] font-medium"
                style={{
                  backgroundColor: isLearned ? `${color}15` : "var(--color-bg-surface)",
                  color: isLearned ? color : "var(--color-text-secondary)",
                  border: `1px solid ${isLearned ? `${color}30` : "var(--color-border-subtle)"}`,
                }}
              >
                {isLearned && (
                  <motion.span
                    initial={{ opacity: 0, scale: 0 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.2, delay: 0.1 }}
                    className="mr-1"
                  >
                    &#10003;
                  </motion.span>
                )}
                {section.label}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
