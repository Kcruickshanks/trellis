"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { usePanelStore } from "@/stores/panel-store";
import { ConversationList } from "./ConversationList";
import { TeamList } from "./TeamList";
import { UserArea } from "./UserArea";
import { ProjectCreationDrawer } from "@/components/project/ProjectCreationDrawer";
import { SkeletonLine } from "@/components/ui/Skeleton";

interface ProjectItem {
  id: string;
  name: string;
}

/**
 * Sprint 3 — projects-as-top-level-IA sidebar.
 *
 * Replaces Phase 9b's ProjectSwitcher dropdown + flat Chats section with a
 * nested Projects section: each project is a disclosure (▸/▾) that, when
 * expanded, renders its own ConversationList(projectId=...). Active project
 * auto-expands; others collapsed by default.
 *
 * "+ New project" opens the conversational drawer (Surface 3 of the plan).
 * Switching project updates the workspace-store, navigates to /project/<id>,
 * and clears the workspace panel state (Sprint 2 invariant preserved).
 */
export function Sidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const expanded = useWorkspaceStore((s) => s.sidebarExpanded);
  const toggleSidebar = useWorkspaceStore((s) => s.toggleSidebar);
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const setActiveProject = useWorkspaceStore((s) => s.setActiveProject);
  const setDefaultProjectId = useWorkspaceStore((s) => s.setDefaultProjectId);
  const projectListVersion = useWorkspaceStore((s) => s.projectListVersion);
  const sidebarSections = useWorkspaceStore((s) => s.sidebarSections);
  const toggleSection = useWorkspaceStore((s) => s.toggleSection);
  const onboardingDismissed = useWorkspaceStore((s) => s.onboardingDismissed);

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  // Tracks per-project disclosure (▸/▾). Default is "active project expanded";
  // explicit user toggles override that default. Lives in component state,
  // not the persisted store, so a fresh page load always re-collapses to the
  // active-only default rather than restoring a stale set of expansions.
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);

  const fetchProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/projects");
      if (!res.ok) return;
      const data = await res.json();
      const list = (data.projects ?? []) as ProjectItem[];
      setProjects(list);
      const general = list.find((p) => p.name === "General");
      if (general) setDefaultProjectId(general.id);
      // Default-select first available project if the store's active is unset
      // OR points at a project that no longer exists (stale localStorage).
      if (list.length > 0) {
        const exists = activeProjectId && list.some((p) => p.id === activeProjectId);
        if (!exists) {
          const pick = general ?? list[0];
          setActiveProject(pick.id, pick.name);
        }
      }
    } catch {
      // Silent fail — sidebar still renders; the user can refresh.
    } finally {
      setProjectsLoading(false);
    }
  }, [setDefaultProjectId, setActiveProject, activeProjectId]);

  useEffect(() => {
    fetchProjects();
    // projectListVersion bumps on create/rename/delete — refetch.
  }, [fetchProjects, projectListVersion]);

  // Auto-expand the active project. If the user has explicitly toggled this
  // project's disclosure, leave their decision alone — only the FIRST time
  // a project becomes active does it auto-expand.
  useEffect(() => {
    if (!activeProjectId) return;
    setExpandedProjects((prev) => {
      if (prev.has(activeProjectId)) return prev;
      const next = new Set(prev);
      next.add(activeProjectId);
      return next;
    });
  }, [activeProjectId]);

  function handleProjectToggle(projectId: string) {
    setExpandedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
  }

  function handleProjectSwitch(project: ProjectItem) {
    const isSwitch = project.id !== activeProjectId;
    setActiveProject(project.id, project.name);
    setExpandedProjects((prev) => {
      const next = new Set(prev);
      next.add(project.id);
      return next;
    });
    if (isSwitch) {
      // Sprint 2 invariant: clear workspace panel state on project switch so a
      // freshly-loaded project doesn't show stale tabs from the prior project.
      usePanelStore.getState().clearTasks();
    }
    router.push(`/project/${project.id}`);
  }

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
          <CollapsedIcon emoji="💬" label="Chats" href="/chat" active={pathname === "/chat"} />
          <CollapsedIcon emoji="👥" label="Team" href="/team" active={pathname === "/team"} />
          <CollapsedIcon emoji="➕" label="Add teammate" href="/interview?type=specialist" />
        </div>
        <div className="flex-1" />
        <CollapsedIcon emoji="🌿" label="Memory" href="/memory" active={pathname === "/memory"} />
        <CollapsedIcon emoji="&#9881;" label="Settings" href="/settings" />
        <div className="mt-1" />
        <UserArea collapsed />
      </div>

      {/* ── Expanded sidebar ── */}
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

        {/* Scrollable content area */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          {/* Projects Section — top-level IA */}
          <div className="px-3 pt-3 pb-1">
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="text-[10px] font-semibold text-text-secondary uppercase tracking-[0.08em]">
                Projects
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="w-[18px] h-[18px] flex items-center justify-center rounded text-accent-primary text-sm font-light hover:bg-bg-surface transition-colors"
                title="New project"
                aria-label="New project"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                +
              </button>
            </div>

            {projectsLoading ? (
              <div className="flex flex-col gap-2 px-1 py-1">
                <SkeletonLine className="h-3 w-[80%]" />
                <SkeletonLine className="h-3 w-[60%]" />
                <SkeletonLine className="h-3 w-[70%]" />
              </div>
            ) : projects.length === 0 ? (
              <p className="px-1 py-2 text-[11px] text-text-secondary leading-relaxed">
                No projects yet. Create one to start organizing your work.
              </p>
            ) : (
              <ul className="space-y-1">
                {projects.map((project) => {
                  const isActive = project.id === activeProjectId;
                  const isOpen = expandedProjects.has(project.id);
                  return (
                    <li key={project.id}>
                      <ProjectRow
                        project={project}
                        isActive={isActive}
                        isOpen={isOpen}
                        onToggle={() => handleProjectToggle(project.id)}
                        onSwitch={() => handleProjectSwitch(project)}
                      />
                      {isOpen && (
                        <div className="mt-1 ml-3.5 pl-2 border-l border-border-subtle">
                          <ConversationList projectId={project.id} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Team Section — moved below Projects in the new IA */}
          <SidebarSection
            label="Team"
            open={sidebarSections.team}
            onToggle={() => toggleSection("team")}
            action={{ label: "Add teammate", href: "/interview?type=specialist" }}
            pulseAction={!onboardingDismissed}
          >
            <TeamList />
          </SidebarSection>
        </div>

        {/* Memory — fixed link above the user area */}
        <MemoryLink />

        {/* User Area */}
        <UserArea />
      </div>

      <ProjectCreationDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}

/* ---------- Internal helpers ---------- */

function ProjectRow({
  project,
  isActive,
  isOpen,
  onToggle,
  onSwitch,
}: {
  project: ProjectItem;
  isActive: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onSwitch: () => void;
}) {
  return (
    <div
      className={`group flex items-center gap-1 rounded-md px-1 py-1 transition-colors ${
        isActive ? "bg-accent-soft/15" : "hover:bg-bg-surface"
      }`}
      style={{ transitionDuration: "var(--duration-micro)" }}
    >
      <button
        type="button"
        onClick={onToggle}
        className="shrink-0 w-4 h-4 flex items-center justify-center text-text-secondary hover:text-text-primary"
        aria-expanded={isOpen}
        aria-label={isOpen ? "Collapse project" : "Expand project"}
      >
        <span
          className="text-[8px] transition-transform"
          style={{
            transform: isOpen ? "rotate(90deg)" : "rotate(0deg)",
            transitionDuration: "var(--duration-micro)",
          }}
        >
          ▶
        </span>
      </button>
      <button
        type="button"
        onClick={onSwitch}
        className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
      >
        <span
          className={`truncate text-[13px] font-medium ${
            isActive ? "text-text-primary" : "text-text-primary/90"
          }`}
        >
          {project.name}
        </span>
        {isActive && (
          <span aria-hidden className="shrink-0 text-[10px] text-accent-soft">
            ✓
          </span>
        )}
      </button>
    </div>
  );
}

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
    <div className="px-3 pt-3 pb-1 border-t border-border-subtle/40 mt-2">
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
      <div style={{ display: open ? "block" : "none" }}>{children}</div>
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
        <span aria-hidden style={{ fontSize: "11px" }}>
          🌿
        </span>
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
        active
          ? "bg-accent-primary text-white"
          : "opacity-60 hover:opacity-100 hover:bg-bg-surface"
      }`}
      title={label}
      style={{ transitionDuration: "var(--duration-micro)" }}
    >
      {emoji}
    </a>
  );
}
