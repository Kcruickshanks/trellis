"use client";

import { usePanelStore } from "@/stores/panel-store";

/**
 * Sprint 3 — editorial-style header for the project homepage.
 *
 * Fraunces 32px project name reads as a chapter title; the description below
 * sits as a pull-quote (italic, sage). The right-aligned [Workspace ▷] button
 * docks the existing WorkspacePanel — same component the SidebarLayout already
 * mounts on /project/[id] (after Step 7's mount-condition change). This is the
 * only chrome on the page; project settings (rename, edit brief, archive,
 * delete) is deferred to Sprint 3.1.
 */

interface ProjectHeaderProps {
  name: string;
  description: string | null;
}

export function ProjectHeader({ name, description }: ProjectHeaderProps) {
  const panelOpen = usePanelStore((s) => s.panelOpen);
  const togglePanel = usePanelStore((s) => s.togglePanel);

  return (
    <header className="border-b border-border-subtle px-8 py-7">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0 flex-1">
          <h1
            className="font-[family-name:var(--font-display)] text-[32px] font-semibold leading-tight text-text-primary"
            style={{ letterSpacing: "-0.015em" }}
          >
            {name}
          </h1>
          {description && (
            <>
              <div className="mt-3 mb-3 h-px w-8 bg-accent-soft/60" aria-hidden />
              <p
                className="font-[family-name:var(--font-display)] text-[16px] italic leading-relaxed text-text-secondary max-w-[64ch] whitespace-pre-line"
                style={{ letterSpacing: "0.005em" }}
              >
                {description}
              </p>
            </>
          )}
        </div>

        <button
          onClick={togglePanel}
          className="shrink-0 inline-flex items-center gap-2 rounded-md border border-border-subtle px-3 py-1.5 text-xs text-text-secondary hover:text-text-primary hover:border-text-secondary/40 transition-colors"
          style={{ transitionDuration: "var(--duration-micro)" }}
          aria-label={panelOpen ? "Close workspace panel" : "Open workspace panel"}
          title={panelOpen ? "Close workspace" : "Open workspace"}
        >
          <span>{panelOpen ? "Workspace" : "Workspace"}</span>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
            <rect
              x="0.75"
              y="1.5"
              width="10.5"
              height="9"
              rx="1"
              stroke="currentColor"
              strokeWidth="1.2"
            />
            <line
              x1="7.5"
              y1="1.5"
              x2="7.5"
              y2="10.5"
              stroke="currentColor"
              strokeWidth="1.2"
            />
          </svg>
        </button>
      </div>
    </header>
  );
}
