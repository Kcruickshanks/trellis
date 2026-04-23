"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { usePanelStore } from "@/stores/panel-store";

/**
 * Sprint 1 HITL: Action bar that slides up from the bottom of the workspace
 * panel when the orchestrator pauses at a checkpoint. Shows the specialist
 * name, step progress, countdown timer, and Continue / Revise buttons.
 *
 * Greenhouse Minimal design: warm cream surface, rounded corners, subtle
 * upward shadow. Fraunces for the heading, DM Sans for body and buttons.
 */

const COUNTDOWN_SECONDS = 180; // 3 minutes — matches server-side CHECKPOINT_TIMEOUT_MS

export function CheckpointBar() {
  const checkpoint = usePanelStore((s) => s.checkpoint);
  const clearCheckpoint = usePanelStore((s) => s.clearCheckpoint);

  const [isRevising, setIsRevising] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);
  const [isSending, setIsSending] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Ref to the active countdown interval so `handleDecision` can cancel it
  // when the user submits — prevents the timer from double-firing after the
  // user has already POSTed a decision.
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Ref to `isSending` so the countdown's setInterval callback always reads
  // the latest value instead of the initial-closure version (stale).
  const isSendingRef = useRef(false);
  useEffect(() => {
    isSendingRef.current = isSending;
  }, [isSending]);
  // CS-F2: guard against React's strict-mode / concurrent-rendering running
  // the side-effect effect body more than once for the same `secondsLeft === 0`
  // transition. Reset whenever a new checkpoint arrives so the auto-continue
  // can fire once per checkpoint.
  const firedRef = useRef(false);

  // Reset state when checkpoint changes
  useEffect(() => {
    if (checkpoint) {
      setIsRevising(false);
      setFeedback("");
      setSecondsLeft(COUNTDOWN_SECONDS);
      setIsSending(false);
      firedRef.current = false;
    }
  }, [checkpoint?.agentId, checkpoint?.stepIndex]);

  const handleDecision = useCallback(
    async (action: "continue" | "revise", revisionFeedback?: string) => {
      if (!checkpoint || isSendingRef.current) return;
      isSendingRef.current = true;
      setIsSending(true);
      // Cancel the auto-continue countdown so it doesn't fire a second POST
      // while our user-initiated one is in flight.
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }
      try {
        const resp = await fetch(`/api/checkpoint/${checkpoint.runId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            ...(revisionFeedback ? { feedback: revisionFeedback } : {}),
          }),
        });
        if (!resp.ok) {
          const body = await resp.json().catch(() => ({}));
          console.error("[CheckpointBar] POST failed:", resp.status, body);
          // 409 means the run already moved on (server timed out, auto-continue
          // fired, or a duplicate POST). The bar is stale — clear it so the
          // user isn't stuck with a dead button.
          if (resp.status === 409) {
            clearCheckpoint();
            return;
          }
          // Non-ok non-409: surface the error instead of silently leaving the
          // bar up with a confused user. Part of the Bug B instrumentation —
          // prior version swallowed the failure to console only.
          const detail =
            typeof body === "object" && body !== null && "error" in body
              ? String((body as { error: unknown }).error)
              : `Request failed (${resp.status})`;
          toast.error(`Checkpoint update failed: ${detail}`, { duration: 5000 });
          isSendingRef.current = false;
          setIsSending(false);
          return;
        }
        clearCheckpoint();
      } catch (err) {
        console.error("[CheckpointBar] decision POST failed:", err);
        toast.error(
          err instanceof Error && /fetch|network/i.test(err.message)
            ? "Couldn't reach the server. Try again."
            : "Something went wrong sending your decision. Try again.",
          { duration: 5000 },
        );
        isSendingRef.current = false;
        setIsSending(false);
      }
    },
    [checkpoint, clearCheckpoint],
  );

  // CS-F2: countdown effect is now TWO effects so the setState updater stays
  // pure (React contract: updaters MUST NOT have side effects). Effect 1
  // ticks the counter; Effect 2 fires the auto-continue when the counter
  // reaches zero. `firedRef` + `isSendingRef` guard against double-fire.

  // Effect 1: pure tick.
  useEffect(() => {
    if (!checkpoint) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    countdownIntervalRef.current = timer;
    return () => {
      clearInterval(timer);
      countdownIntervalRef.current = null;
    };
  }, [checkpoint?.agentId, checkpoint?.stepIndex]);

  // Effect 2: side effect on hit-zero. Fires handleDecision once per
  // checkpoint when the countdown hits zero and the user hasn't submitted.
  useEffect(() => {
    if (!checkpoint) return;
    if (secondsLeft !== 0) return;
    if (firedRef.current || isSendingRef.current) return;
    firedRef.current = true;
    // Stop the ticking — we've hit zero and are firing the decision now.
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    handleDecision("continue");
  }, [secondsLeft, checkpoint, handleDecision]);

  // Focus textarea when revise mode opens
  useEffect(() => {
    if (isRevising && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [isRevising]);

  const handleReviseSubmit = useCallback(() => {
    const trimmed = feedback.trim();
    if (!trimmed) return;
    handleDecision("revise", trimmed);
  }, [feedback, handleDecision]);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  if (!checkpoint) return null;

  const progressPercent = (checkpoint.stepIndex / checkpoint.totalSteps) * 100;

  return (
    <AnimatePresence>
      <motion.div
        key={`${checkpoint.agentId}-${checkpoint.stepIndex}`}
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 20, opacity: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        style={{
          borderTop: "1px solid #E8E4DF",
          background: "#FFFBF5",
          padding: "16px 20px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        {/* Header row: agent name + step progress + countdown */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            {/* Step progress bar */}
            <div
              style={{
                width: "40px",
                height: "4px",
                borderRadius: "2px",
                background: "#E8E4DF",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${progressPercent}%`,
                  height: "100%",
                  borderRadius: "2px",
                  background: "#A3B18A",
                  transition: "width 0.3s ease",
                }}
              />
            </div>
            <span
              style={{
                fontFamily: "var(--font-dm-sans), sans-serif",
                fontSize: "13px",
                color: "#2D2D2D",
                fontWeight: 500,
              }}
            >
              <span style={{ fontFamily: "var(--font-fraunces), serif", fontWeight: 600 }}>
                {checkpoint.agentName}
              </span>
              {" finished"}
              {checkpoint.totalSteps > 1 && (
                <span style={{ color: "#7D7168", fontWeight: 400 }}>
                  {" \u00b7 step "}
                  {checkpoint.stepIndex}
                  {" of "}
                  {checkpoint.totalSteps}
                </span>
              )}
            </span>
          </div>

          {/* Countdown */}
          <span
            style={{
              fontFamily: "var(--font-dm-sans), sans-serif",
              fontSize: "12px",
              color: "#7D7168",
              fontVariantNumeric: "tabular-nums",
              opacity: secondsLeft <= 30 ? 1 : 0.6,
              transition: "opacity 0.3s",
            }}
          >
            {formatTime(secondsLeft)}
          </span>
        </div>

        {/* Revise textarea (expanded) */}
        <AnimatePresence>
          {isRevising && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              style={{ overflow: "hidden" }}
            >
              <textarea
                ref={textareaRef}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleReviseSubmit();
                  }
                  if (e.key === "Escape") {
                    setIsRevising(false);
                    setFeedback("");
                  }
                }}
                placeholder="What should be different?"
                rows={2}
                style={{
                  width: "100%",
                  resize: "none",
                  border: "1px solid #E8E4DF",
                  borderRadius: "8px",
                  padding: "10px 12px",
                  fontFamily: "var(--font-dm-sans), sans-serif",
                  fontSize: "13px",
                  color: "#2D2D2D",
                  background: "#FAF6F1",
                  outline: "none",
                  transition: "border-color 0.15s",
                }}
                onFocus={(e) => { e.currentTarget.style.borderColor = "#A3B18A"; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = "#E8E4DF"; }}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Action buttons */}
        <div style={{ display: "flex", gap: "8px" }}>
          {isRevising ? (
            <>
              <button
                onClick={() => { setIsRevising(false); setFeedback(""); }}
                disabled={isSending}
                style={{
                  flex: "0 0 auto",
                  padding: "8px 16px",
                  borderRadius: "8px",
                  border: "1px solid #E8E4DF",
                  background: "transparent",
                  fontFamily: "var(--font-dm-sans), sans-serif",
                  fontSize: "13px",
                  fontWeight: 500,
                  color: "#7D7168",
                  cursor: "pointer",
                  transition: "background 0.15s",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "#F5F0E8"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
              >
                Cancel
              </button>
              <button
                onClick={handleReviseSubmit}
                disabled={!feedback.trim() || isSending}
                style={{
                  flex: 1,
                  padding: "8px 16px",
                  borderRadius: "8px",
                  border: "none",
                  background: feedback.trim() ? "#C45D3E" : "#E8E4DF",
                  fontFamily: "var(--font-dm-sans), sans-serif",
                  fontSize: "13px",
                  fontWeight: 600,
                  color: feedback.trim() ? "#FFFBF5" : "#7D7168",
                  cursor: feedback.trim() ? "pointer" : "default",
                  transition: "background 0.15s, color 0.15s",
                  opacity: isSending ? 0.6 : 1,
                }}
              >
                {isSending ? "Sending..." : "Send Revision"}
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => handleDecision("continue")}
                disabled={isSending}
                style={{
                  flex: 1,
                  padding: "8px 16px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#1B4332",
                  fontFamily: "var(--font-dm-sans), sans-serif",
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "#FFFBF5",
                  cursor: "pointer",
                  transition: "background 0.15s",
                  opacity: isSending ? 0.6 : 1,
                }}
                onMouseEnter={(e) => { if (!isSending) e.currentTarget.style.background = "#2D5A45"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "#1B4332"; }}
              >
                {checkpoint.phase === "pre_review" ? "Continue to Review" : "Continue"}
              </button>
              <button
                onClick={() => setIsRevising(true)}
                disabled={isSending}
                style={{
                  flex: "0 0 auto",
                  padding: "8px 16px",
                  borderRadius: "8px",
                  border: "1px solid #C45D3E",
                  background: "transparent",
                  fontFamily: "var(--font-dm-sans), sans-serif",
                  fontSize: "13px",
                  fontWeight: 500,
                  color: "#C45D3E",
                  cursor: "pointer",
                  transition: "background 0.15s",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "#C45D3E12"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
              >
                Revise
              </button>
            </>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
