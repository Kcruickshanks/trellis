"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { composeDescription } from "./utils";

/**
 * Sprint 3 — side-drawer for conversational project creation.
 *
 * Slides in from the right over whatever page the user was on. 3 prose fields:
 *   1. Name (required)
 *   2. What's this project about? (required, becomes prefix of `description`)
 *   3. Anything else the team should know? (optional, appended to description)
 *
 * Submit composes the 2-3 answers into a single description paragraph and
 * POSTs to /api/projects. The Chunk 0.6 prompt-injection plumbing already
 * surfaces `description` to every agent's system prompt at dispatch — this
 * drawer is the capture surface that makes that injection useful in practice.
 *
 * After successful create: closes drawer, sets active project in workspace
 * store, bumps the projects-list version (sidebar re-fetches), navigates to
 * the new project's homepage. Forward-compat note: same drawer shape (right-
 * docked, dim backdrop, prose field stack) is what BM-Core's pre-brief
 * clarifying-questions surface will reuse.
 */

interface ProjectCreationDrawerProps {
  open: boolean;
  onClose: () => void;
}

interface CreateResponse {
  project: { id: string; name: string };
}

export function ProjectCreationDrawer({ open, onClose }: ProjectCreationDrawerProps) {
  const router = useRouter();
  const setActiveProject = useWorkspaceStore((s) => s.setActiveProject);
  const bumpProjectList = useWorkspaceStore((s) => s.bumpProjectList);

  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [extra, setExtra] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);

  // Reset fields when the drawer is freshly opened so a cancelled-then-
  // reopened drawer doesn't ghost the previous attempt's text.
  useEffect(() => {
    if (open) {
      setName("");
      setAbout("");
      setExtra("");
      setSubmitting(false);
      // Focus the first field once the slide-in is committed; small delay so
      // the focus doesn't fight the Framer Motion frame.
      const t = setTimeout(() => nameInputRef.current?.focus(), 100);
      return () => clearTimeout(t);
    }
  }, [open]);

  // Escape closes; declared at the document level so the user doesn't have
  // to focus anything specific. Disabled while submitting to avoid losing
  // an in-flight create.
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) {
        e.preventDefault();
        onClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, submitting, onClose]);

  const canSubmit = name.trim().length > 0 && about.trim().length > 0 && !submitting;

  async function handleSubmit() {
    if (!canSubmit) return;
    setSubmitting(true);

    const payload = {
      name: name.trim(),
      description: composeDescription(about, extra),
    };

    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as CreateResponse;

      // Tell the rest of the app about it in this order:
      //   1. set active so the sidebar highlight + workspace header reflect it
      //   2. bump the project list version so the sidebar's projects effect re-fetches
      //   3. navigate to the new project's homepage
      setActiveProject(data.project.id, data.project.name);
      bumpProjectList();
      toast.success(`Project "${data.project.name}" created`);
      onClose();
      router.push(`/project/${data.project.id}`);
    } catch (err) {
      console.warn(
        "[ProjectCreationDrawer] create failed:",
        err instanceof Error ? err.message : err,
      );
      toast.error("Failed to create project");
      setSubmitting(false);
    }
  }

  // Submit handlers per field type:
  //   - name (single-line): Enter submits
  //   - textareas: Cmd/Ctrl+Enter submits (plain Enter creates a newline)
  function handleNameKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  }
  function handleTextareaKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSubmit();
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex justify-end"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          {/* Backdrop */}
          <motion.div
            className="absolute inset-0 bg-black/30 backdrop-blur-sm"
            onClick={() => {
              if (!submitting) onClose();
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          {/* Drawer */}
          <motion.aside
            role="dialog"
            aria-label="Create project"
            className="relative z-10 h-full w-full max-w-[480px] bg-bg-elevated shadow-2xl border-l border-border-subtle flex flex-col"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
          >
            {/* Header */}
            <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-border-subtle">
              <div>
                <h2
                  className="font-[family-name:var(--font-display)] text-2xl font-semibold text-text-primary"
                  style={{ letterSpacing: "-0.01em" }}
                >
                  New project
                </h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Quick context so your team can adapt.
                </p>
              </div>
              <button
                onClick={() => {
                  if (!submitting) onClose();
                }}
                className="rounded-md p-1 text-text-secondary hover:text-text-primary hover:bg-bg-surface transition-colors disabled:opacity-50"
                style={{ transitionDuration: "var(--duration-micro)" }}
                aria-label="Close drawer"
                disabled={submitting}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M3 3l10 10M13 3L3 13"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              <Field
                label="What's it called?"
                required
                helper="A short name your team can recognize at a glance."
              >
                <input
                  ref={nameInputRef}
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={handleNameKeyDown}
                  placeholder="Marketing Q3"
                  disabled={submitting}
                  className="w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-sm text-text-primary placeholder:text-text-secondary/50 focus:border-accent-primary/40 focus:outline-none focus:ring-2 focus:ring-accent-primary/15 disabled:opacity-50"
                />
              </Field>

              <Field
                label="What's this project about?"
                required
                helper="One or two sentences. This is what your team will know about the project — every chat you have here picks it up automatically."
              >
                <textarea
                  value={about}
                  onChange={(e) => setAbout(e.target.value)}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder="Launching the new SaaS pricing tier to mid-market buyers."
                  disabled={submitting}
                  rows={3}
                  className="w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-sm text-text-primary placeholder:text-text-secondary/50 focus:border-accent-primary/40 focus:outline-none focus:ring-2 focus:ring-accent-primary/15 disabled:opacity-50 resize-none"
                />
              </Field>

              <Field
                label="Anything else the team should know?"
                helper="Optional — tone, audience, hard rules, things to avoid."
              >
                <textarea
                  value={extra}
                  onChange={(e) => setExtra(e.target.value)}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder="Avoid mentioning competitors by name."
                  disabled={submitting}
                  rows={3}
                  className="w-full rounded-lg border border-border-subtle bg-bg-primary px-3 py-2 text-sm text-text-primary placeholder:text-text-secondary/50 focus:border-accent-primary/40 focus:outline-none focus:ring-2 focus:ring-accent-primary/15 disabled:opacity-50 resize-none"
                />
              </Field>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border-subtle bg-bg-elevated">
              <button
                onClick={() => {
                  if (!submitting) onClose();
                }}
                disabled={submitting}
                className="rounded-lg px-4 py-2 text-sm text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={!canSubmit}
                className="rounded-lg bg-accent-primary px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                {submitting ? "Creating..." : "Create project"}
              </button>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Field({
  label,
  required,
  helper,
  children,
}: {
  label: string;
  required?: boolean;
  helper?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <span className="text-sm font-medium text-text-primary">
          {label}
          {required && (
            <span className="ml-1 text-text-secondary text-[11px]" aria-hidden>
              ·
            </span>
          )}
        </span>
      </div>
      {children}
      {helper && (
        <p className="mt-1 text-[11px] text-text-secondary leading-relaxed">{helper}</p>
      )}
    </label>
  );
}

