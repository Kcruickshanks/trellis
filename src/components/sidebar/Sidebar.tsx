"use client";

import { useWorkspaceStore } from "@/stores/workspace-store";
import { ProjectSwitcher } from "./ProjectSwitcher";
import { ConversationList } from "./ConversationList";
import { TeamList } from "./TeamList";
import { UserArea } from "./UserArea";

export function Sidebar() {
  const expanded = useWorkspaceStore((s) => s.sidebarExpanded);
  const toggleSidebar = useWorkspaceStore((s) => s.toggleSidebar);
  const sections = useWorkspaceStore((s) => s.sidebarSections);
  const toggleSection = useWorkspaceStore((s) => s.toggleSection);
  const onboardingDismissed = useWorkspaceStore((s) => s.onboardingDismissed);

  return (
    <>
      {/* ── Collapsed icon rail ── */}
      <div
        className="h-full flex-col items-center py-3 px-0"
        style={{ display: expanded ? "none" : "flex" }}
      >
        <span className="text-lg mb-1">🌿</span>
        <button
          onClick={toggleSidebar}
          className="w-7 h-7 flex items-center justify-center rounded text-text-secondary text-sm mb-2 hover:bg-bg-surface transition-colors"
          aria-label="Expand sidebar"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          ››
        </button>
        <div className="flex flex-col items-center gap-1 mt-1">
          <CollapsedIcon emoji="💬" label="Chats" href="/chat" active />
          <CollapsedIcon emoji="👥" label="Team" href="/team" />
          <CollapsedIcon emoji="➕" label="Add teammate" href="/interview?type=specialist" />
        </div>
        <div className="flex-1" />
        <CollapsedIcon emoji="🌿" label="Memory" href="/memory" />
        <CollapsedIcon emoji="&#9881;" label="Settings" href="/settings" />
        <div className="mt-1" />
        <UserArea collapsed />
      </div>

      {/* ── Expanded sidebar ── */}
      {/* Always mounted so child components keep their fetched data. Hidden via CSS when collapsed. */}
      <div
        className="h-full flex-col overflow-hidden"
        style={{ display: expanded ? "flex" : "none" }}
      >
        {/* Header: Logo + Collapse */}
        <div className="flex items-center justify-between px-3.5 py-3 border-b border-border-subtle">
          <div className="flex items-center gap-2">
            <span className="text-lg">🌿</span>
            <span className="font-[family-name:var(--font-display)] font-bold text-accent-primary text-[15px] tracking-tight">
              Trellis
            </span>
          </div>
          <button
            onClick={toggleSidebar}
            className="w-6 h-6 flex items-center justify-center rounded text-text-secondary text-sm hover:bg-bg-surface transition-colors"
            aria-label="Collapse sidebar"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            ‹‹
          </button>
        </div>

        {/* Project Switcher */}
        <ProjectSwitcher />

        {/* Scrollable content area */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          {/* Chats Section */}
          <SidebarSection
            label="Chats"
            open={sections.chats}
            onToggle={() => toggleSection("chats")}
            action={{ label: "New chat", href: "/chat" }}
          >
            <ConversationList />
          </SidebarSection>

          {/* Team Section */}
          <SidebarSection
            label="Team"
            open={sections.team}
            onToggle={() => toggleSection("team")}
            action={{ label: "Add teammate", href: "/interview?type=specialist" }}
            pulseAction={!onboardingDismissed}
          >
            <TeamList />
          </SidebarSection>
        </div>

        {/* Memory — fixed flat link just above the user area, separated by
            UserArea's top border. Lives outside the scroll region so it
            stays anchored alongside the auth/settings affordances. */}
        <MemoryLink />

        {/* User Area */}
        <UserArea />
      </div>
    </>
  );
}

/* ---------- Internal helpers ---------- */

function SidebarSection({
  label,
  open,
  onToggle,
  action,
  pulseAction,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  action?: { label: string; href: string };
  pulseAction?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="px-3 pt-2 pb-1">
      <div className="flex items-center justify-between px-1 mb-1">
        <button
          onClick={onToggle}
          className="text-[10px] font-semibold text-text-secondary uppercase tracking-[0.08em] hover:text-text-primary transition-colors flex items-center gap-1"
          aria-expanded={open}
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          <span
            className="text-[8px] transition-transform"
            style={{
              transform: open ? "rotate(90deg)" : "rotate(0deg)",
              transitionDuration: "var(--duration-micro)",
            }}
          >
            ▶
          </span>
          {label}
        </button>
        {action && (
          <a
            href={action.href}
            className={`w-[18px] h-[18px] flex items-center justify-center rounded text-accent-primary text-sm font-light hover:bg-bg-surface transition-colors${pulseAction ? " animate-gentle-pulse" : ""}`}
            title={action.label}
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            +
          </a>
        )}
      </div>
      {/* Always mounted — hidden via CSS so children keep their state/data */}
      <div style={{ display: open ? "block" : "none" }}>
        {children}
      </div>
    </div>
  );
}

function MemoryLink() {
  return (
    <div className="px-3 pb-2 pt-2">
      <a
        href="/memory"
        className="flex items-center gap-2 rounded px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-text-secondary hover:bg-bg-surface hover:text-text-primary transition-colors"
        style={{ transitionDuration: "var(--duration-micro)" }}
      >
        <span aria-hidden="true" style={{ fontSize: "11px" }}>🌿</span>
        Memory
      </a>
    </div>
  );
}

function CollapsedIcon({
  emoji,
  label,
  href,
  active,
}: {
  emoji: string;
  label: string;
  href: string;
  active?: boolean;
}) {
  return (
    <a
      href={href}
      className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm transition-colors ${
        active ? "bg-accent-primary text-white" : "opacity-60 hover:opacity-100 hover:bg-bg-surface"
      }`}
      title={label}
      style={{ transitionDuration: "var(--duration-micro)" }}
    >
      {emoji}
    </a>
  );
}
