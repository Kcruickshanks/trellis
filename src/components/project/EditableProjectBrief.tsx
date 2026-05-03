"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Sprint 3 — inline editor for the project brief on the homepage.
 *
 * Design intent: keep the editorial calm of ProjectHeader by hiding the
 * affordance until hover, then revealing a small italic "Edit" word in the
 * top-right of the brief block (same vocabulary as `/memory`'s italic "let go"
 * button — sage, Fraunces, low-key). Click-to-edit transforms the prose into a
 * textarea with the same exact typography (no size/font shift, no layout
 * jump). Save/Cancel surface below the field.
 *
 * Empty-brief case: shows a subtle "Add a project brief" placeholder on hover
 * with the same affordance, opens the editor with an empty textarea.
 */

interface EditableProjectBriefProps {
  projectId: string;
  initialDescription: string | null;
  onUpdated: (newDescription: string | null) => void;
}

const SAGE = "var(--color-accent-soft)";
const SAGE_DEEP = "#6B8552";

export function EditableProjectBrief({
  projectId,
  initialDescription,
  onUpdated,
}: EditableProjectBriefProps) {
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [hovered, setHovered] = useState(false);
  const [draft, setDraft] = useState(initialDescription ?? "");
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const description = initialDescription?.trim() ?? "";
  const hasBrief = description.length > 0;

  // Focus + select-all when entering edit mode so the user can type-over or
  // navigate with arrow keys immediately. Auto-resize the textarea to its
  // initial content height so the field doesn't jump into a tiny default.
  useEffect(() => {
    if (mode === "edit" && textareaRef.current) {
      const ta = textareaRef.current;
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
      autoResize(ta);
    }
  }, [mode]);

  function enterEdit() {
    setDraft(initialDescription ?? "");
    setMode("edit");
  }

  function cancel() {
    setDraft(initialDescription ?? "");
    setMode("view");
  }

  async function save() {
    const trimmed = draft.trim();
    const previous = (initialDescription ?? "").trim();
    if (trimmed === previous) {
      // No-op edit — just exit edit mode without a network round-trip.
      setMode("view");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // Send empty string as null so the user can clear the brief if they
        // want — server-side `description` is nullable.
        body: JSON.stringify({ description: trimmed.length > 0 ? trimmed : null }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      onUpdated(trimmed.length > 0 ? trimmed : null);
      setMode("view");
      toast.success("Brief updated");
    } catch (err) {
      console.warn(
        "[EditableProjectBrief] PATCH failed:",
        err instanceof Error ? err.message : err,
      );
      toast.error("Couldn't update the brief");
    } finally {
      setSaving(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      save();
    }
  }

  if (mode === "edit") {
    return (
      <div className="relative max-w-[64ch]">
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            autoResize(e.currentTarget);
          }}
          onKeyDown={handleKeyDown}
          placeholder="What's this project about? Tone, audience, hard rules — your team picks this up automatically."
          disabled={saving}
          className="w-full resize-none rounded-md border bg-bg-elevated px-3 py-2 text-[15px] leading-relaxed text-text-primary placeholder:text-text-secondary/50 focus:outline-none disabled:opacity-50"
          style={{
            borderColor: SAGE,
            boxShadow: `0 0 0 3px ${SAGE}24`,
            transitionProperty: "border-color, box-shadow",
            transitionDuration: "var(--duration-micro)",
            minHeight: "60px",
          }}
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[11px] text-text-secondary">
            <kbd className="font-sans">Cmd</kbd>
            <span className="mx-0.5">·</span>
            <kbd className="font-sans">Enter</kbd> to save, <kbd className="font-sans">Esc</kbd> to cancel
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={cancel}
              disabled={saving}
              className="text-[12px] text-text-secondary hover:text-text-primary transition-colors disabled:opacity-50"
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="rounded-md bg-accent-primary px-3 py-1 text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative max-w-[64ch] cursor-text rounded-md transition-all"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={enterEdit}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          enterEdit();
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={hasBrief ? "Edit project brief" : "Add a project brief"}
      style={{
        // Hover-only sage hairline ring. Sits 4px outside the prose so it
        // doesn't crowd the text. 200ms transition matches the duration-micro
        // token used elsewhere on the homepage.
        boxShadow: hovered
          ? `0 0 0 1px ${SAGE}55, 0 0 0 5px ${SAGE}10`
          : "none",
        padding: "8px 12px",
        margin: "-8px -12px",
        transitionDuration: "var(--duration-micro)",
      }}
    >
      {hasBrief ? (
        <p className="text-[15px] leading-relaxed text-text-secondary whitespace-pre-line">
          {description}
        </p>
      ) : (
        <p
          className="text-[15px] leading-relaxed text-text-secondary/60"
          style={{ fontStyle: hovered ? "italic" : "normal" }}
        >
          {hovered ? "Add a project brief — tone, audience, hard rules." : "—"}
        </p>
      )}

      {/*
        Edit affordance — italic Fraunces, sage. Same visual vocabulary as
        the "let go" affordance on /memory rows. Position: top-right of the
        block. Only visible on hover (opacity transition).
      */}
      <span
        aria-hidden
        className="pointer-events-none absolute right-3 top-2 select-none"
        style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "11px",
          color: SAGE_DEEP,
          opacity: hovered ? 1 : 0,
          transitionProperty: "opacity",
          transitionDuration: "var(--duration-micro)",
        }}
      >
        Edit
      </span>
    </div>
  );
}

function autoResize(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, 480)}px`;
}
