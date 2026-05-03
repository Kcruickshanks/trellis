"use client";

import { usePanelStore } from "@/stores/panel-store";
import { EditableProjectBrief } from "./EditableProjectBrief";

/**
 * Sprint 3 — header for the project homepage.
 *
 * Fraunces 32px project name reads as a chapter title; the brief below is
 * body-text styled (DM Sans, not italic) so it's actually readable as the
 * project's working brief. Brief is click-to-edit with a hover-revealed sage
 * affordance — see `EditableProjectBrief` for the inline-edit interaction.
 * Right-aligned [Workspace ▷] button docks the existing WorkspacePanel.
 */

interface ProjectHeaderProps {
  projectId: string;
  name: string;
  description: string | null;
  onDescriptionUpdated: (newDescription: string | null) => void;
}

export function ProjectHeader({
  projectId,
  name,
  description,
  onDescriptionUpdated,
}: ProjectHeaderProps) {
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
          <div className="mt-3 mb-3 h-px w-8 bg-accent-soft/60" aria-hidden />
          <EditableProjectBrief
            projectId={projectId}
            initialDescription={description}
            onUpdated={onDescriptionUpdated}
          />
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
