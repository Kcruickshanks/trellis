"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

/**
 * Bug 7 auto-resume: sticky banner that slides into the chat area when the
 * user returns from the interview with a pending gap-fill workflow. Shows a
 * short countdown + Cancel button. On countdown completion, fires `onResume`
 * which the caller wires to a POST /api/chat with { resumeRunId }.
 *
 * Greenhouse Minimal: warm cream surface, sage left border, Fraunces heading.
 * Countdown is visible so the user can opt out mid-way ("oh wait, let me
 * tweak the agent first").
 */

const COUNTDOWN_SECONDS = 3;

interface ResumeBannerProps {
  /** The ID of the awaiting_gap workflow run that will be resumed. */
  runId: string;
  /** Called when the countdown completes — caller POSTs the resume. */
  onResume: (runId: string) => void;
  /** Called when the user clicks Cancel — caller clears the banner. */
  onCancel: () => void;
}

export function ResumeBanner({ runId, onResume, onCancel }: ResumeBannerProps) {
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);
  // CS-F2: React's setState updaters MUST be pure — firing `onResume` inside
  // the functional updater violates the contract and under strict-mode /
  // concurrent rendering double-invoke, the side effect can fire twice.
  // Split into: (1) a tick effect that updates state only, (2) a side-effect
  // effect that reacts to the state transition. `firedRef` is a belt-and-
  // suspenders guard against React 19+ concurrent re-runs of the same
  // effect body delivering the side effect more than once.
  const firedRef = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (secondsLeft === 0 && !firedRef.current) {
      firedRef.current = true;
      onResume(runId);
    }
  }, [secondsLeft, onResume, runId]);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: -20, opacity: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        style={{
          borderLeft: "3px solid #A3B18A",
          background: "#FFFBF5",
          padding: "12px 16px",
          margin: "0 0 12px 0",
          borderRadius: "8px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)",
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontFamily: "var(--font-fraunces), serif",
              fontWeight: 600,
              color: "#1B4332",
              fontSize: "14px",
              marginBottom: "2px",
            }}
          >
            Your team is ready
          </div>
          <div
            style={{
              fontFamily: "var(--font-dm-sans), sans-serif",
              fontSize: "12px",
              color: "#7D7168",
            }}
          >
            Resuming your task in {secondsLeft}…
          </div>
        </div>
        <button
          onClick={onCancel}
          style={{
            flex: "0 0 auto",
            padding: "6px 14px",
            borderRadius: "6px",
            border: "1px solid #E8E4DF",
            background: "transparent",
            fontFamily: "var(--font-dm-sans), sans-serif",
            fontSize: "12px",
            fontWeight: 500,
            color: "#7D7168",
            cursor: "pointer",
            transition: "background 0.15s",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = "#F5F0E8";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = "transparent";
          }}
        >
          Cancel
        </button>
      </motion.div>
    </AnimatePresence>
  );
}
