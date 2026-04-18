"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { toast } from "sonner";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { usePanelStore } from "@/stores/panel-store";

interface ProjectItem {
  id: string;
  name: string;
}

export function ProjectSwitcher() {
  const router = useRouter();
  const pathname = usePathname();
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const activeProjectName = useWorkspaceStore((s) => s.activeProjectName);
  const setActiveProject = useWorkspaceStore((s) => s.setActiveProject);
  const setDefaultProjectId = useWorkspaceStore((s) => s.setDefaultProjectId);

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep fetchProjects stable across activeProjectId changes. Prior deps
  // on activeProjectId caused handleCreate's fetchProjects() call to run
  // with a stale closure and re-sync from the stale value, clobbering the
  // freshly-set new project — visual oscillation.
  const fetchProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/projects");
      if (!res.ok) return;
      const data = await res.json();
      const list = (data.projects ?? []) as ProjectItem[];
      setProjects(list);
      const general = list.find((p) => p.name === "General");
      if (general) setDefaultProjectId(general.id);
    } catch {
      // Silently fail — sidebar still renders
    }
  }, [setDefaultProjectId]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  useEffect(() => {
    if (activeProjectId || projects.length === 0) return;
    const general = projects.find((p) => p.name === "General");
    const pick = general ?? projects[0];
    setActiveProject(pick.id, pick.name);
  }, [projects, activeProjectId, setActiveProject]);

  const nameSyncedRef = useRef(false);
  useEffect(() => {
    if (nameSyncedRef.current) return;
    if (!activeProjectId || projects.length === 0) return;
    const active = projects.find((p) => p.id === activeProjectId);
    if (active) {
      setActiveProject(active.id, active.name);
      nameSyncedRef.current = true;
    }
  }, [projects, activeProjectId, setActiveProject]);

  // R3-A: recover from a stale `activeProjectId` that no longer matches any
  // server-side project (deleted, different user, old localStorage). Without
  // this, the button stays on "Loading..." forever because the default-
  // selection effect above skips when `activeProjectId` is truthy.
  const staleCheckedRef = useRef(false);
  useEffect(() => {
    if (staleCheckedRef.current) return;
    if (!activeProjectId || projects.length === 0) return;
    const exists = projects.some((p) => p.id === activeProjectId);
    if (!exists) {
      const general = projects.find((p) => p.name === "General");
      const pick = general ?? projects[0];
      setActiveProject(pick.id, pick.name);
    }
    staleCheckedRef.current = true;
  }, [projects, activeProjectId, setActiveProject]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
        setCreating(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  // Auto-focus the input when creating
  useEffect(() => {
    if (creating && inputRef.current) inputRef.current.focus();
  }, [creating]);

  const activeProject = projects.find((p) => p.id === activeProjectId);

  async function handleCreate() {
    const name = newName.trim();
    if (!name) return;
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) return;
      const data = await res.json();
      setActiveProject(data.project.id, name);
      toast.success(`Project "${name}" created`);
      setNewName("");
      setCreating(false);
      setOpen(false);
      fetchProjects();
    } catch {
      toast.error("Failed to create project");
    }
  }

  return (
    <div className="px-3 py-2" ref={dropdownRef}>
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between gap-1.5 rounded-lg bg-bg-surface px-2 py-1.5 text-left transition-colors hover:bg-border-subtle"
        aria-label="Switch project"
        style={{ transitionDuration: "var(--duration-micro)" }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[13px]">📁</span>
          <span className="text-xs font-semibold text-text-primary truncate">
            {activeProject?.name ?? (activeProjectName && activeProjectName !== "Workspace" ? activeProjectName : "Loading...")}
          </span>
        </div>
        <span className="text-[10px] text-text-secondary shrink-0">▾</span>
      </button>

      {open && (
        <div className="mt-1 rounded-lg border border-border-subtle bg-bg-elevated shadow-sm overflow-hidden z-50">
          {projects.map((p) => (
            <button
              key={p.id}
              onClick={() => {
                const isSwitch = p.id !== activeProjectId;
                setActiveProject(p.id, p.name);
                setOpen(false);
                // Sprint 2: when switching to a different project, clear the
                // workspace panel state and navigate to a fresh /chat (clears
                // the active conversation). Stay on /chat or /team — don't
                // yank users from non-chat pages unnecessarily.
                if (isSwitch) {
                  usePanelStore.getState().clearTasks();
                  if (pathname === "/chat") {
                    router.push("/chat");
                    toast.success(`Switched to "${p.name}"`);
                  }
                }
              }}
              className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs transition-colors ${
                p.id === activeProjectId
                  ? "bg-accent-primary text-white font-medium"
                  : "text-text-primary hover:bg-bg-surface"
              }`}
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              <span className="text-[11px]">📁</span>
              <span className="truncate">{p.name}</span>
            </button>
          ))}

          {creating ? (
            <div className="flex items-center gap-1 px-2 py-1.5 border-t border-border-subtle">
              <input
                ref={inputRef}
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreate();
                  if (e.key === "Escape") { setCreating(false); setNewName(""); }
                }}
                placeholder="Project name"
                className="flex-1 min-w-0 bg-transparent text-xs text-text-primary placeholder:text-text-secondary outline-none"
              />
              <button
                onClick={handleCreate}
                className="text-[10px] font-medium text-accent-primary hover:opacity-80"
              >
                Add
              </button>
            </div>
          ) : (
            <button
              onClick={() => setCreating(true)}
              className="flex w-full items-center gap-2 px-2.5 py-1.5 text-xs text-accent-primary font-medium border-t border-border-subtle hover:bg-bg-surface transition-colors"
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              + New Project
            </button>
          )}
        </div>
      )}
    </div>
  );
}
