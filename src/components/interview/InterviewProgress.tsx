"use client";

import { motion } from "framer-motion";

interface Phase {
  id: string;
  label: string;
}

const TEAM_LEAD_PHASES: Phase[] = [
  { id: "intro", label: "Your name" },
  { id: "identity", label: "Your team lead" },
  { id: "workflow", label: "How you work" },
  { id: "standards", label: "Standards & trust" },
  { id: "preferences", label: "Communication" },
  { id: "finalizing", label: "Creating..." },
];

const SPECIALIST_PHASES: Phase[] = [
  { id: "purpose", label: "What you need" },
  { id: "identity", label: "Identity" },
  { id: "personality", label: "Personality" },
  { id: "confirm", label: "Confirm" },
  { id: "finalizing", label: "Creating..." },
];

interface InterviewProgressProps {
  phase: string;
  isTeamLead: boolean;
  color: string;
}

export function InterviewProgress({ phase, isTeamLead, color }: InterviewProgressProps) {
  const phases = isTeamLead ? TEAM_LEAD_PHASES : SPECIALIST_PHASES;
  const currentIndex = phases.findIndex((p) => p.id === phase);
  const activeIndex = currentIndex === -1 ? 0 : currentIndex;

  return (
    <div className="flex items-center gap-1 px-2">
      {phases.map((p, i) => {
        const isCompleted = i < activeIndex;
        const isActive = i === activeIndex;
        const isFuture = i > activeIndex;

        return (
          <div key={p.id} className="flex items-center gap-1">
            {/* Node */}
            <div className="relative flex flex-col items-center">
              <motion.div
                className="relative flex items-center justify-center rounded-full"
                style={{
                  width: isActive ? 28 : 20,
                  height: isActive ? 28 : 20,
                }}
                animate={{
                  backgroundColor: isCompleted || isActive ? color : "var(--color-border-subtle)",
                  scale: isActive ? [1, 1.08, 1] : 1,
                }}
                transition={{
                  backgroundColor: { duration: 0.4, ease: "easeOut" },
                  scale: { duration: 2, repeat: isActive ? Infinity : 0, ease: "easeInOut" },
                }}
              >
                {isCompleted && (
                  <motion.svg
                    initial={{ opacity: 0, scale: 0.5 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.3 }}
                    width="10" height="10" viewBox="0 0 10 10" fill="none"
                  >
                    <path d="M2 5L4.5 7.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </motion.svg>
                )}
                {isActive && (
                  <motion.div
                    className="h-2 w-2 rounded-full bg-white"
                    animate={{ opacity: [0.6, 1, 0.6] }}
                    transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                  />
                )}
              </motion.div>

              {/* Label — only show for active and completed */}
              {(isActive || isCompleted) && (
                <motion.span
                  initial={{ opacity: 0, y: 2 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.1 }}
                  className="mt-1.5 whitespace-nowrap text-center text-[10px] font-medium"
                  style={{ color: isActive ? color : "var(--color-text-secondary)" }}
                >
                  {p.label}
                </motion.span>
              )}
              {isFuture && (
                <span className="mt-1.5 text-[10px] text-transparent select-none">
                  {p.label}
                </span>
              )}
            </div>

            {/* Connector vine between nodes */}
            {i < phases.length - 1 && (
              <div className="relative mx-0.5 h-[2px] flex-1" style={{ minWidth: 16 }}>
                {/* Background track */}
                <div className="absolute inset-0 rounded-full bg-[var(--color-border-subtle)]" />
                {/* Filled vine */}
                <motion.div
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{ backgroundColor: color }}
                  initial={{ width: "0%" }}
                  animate={{
                    width: isCompleted ? "100%" : isActive ? "50%" : "0%",
                  }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
