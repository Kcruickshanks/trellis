"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

interface WorkspaceState {
  activeProjectId: string | null;
  activeProjectName: string;
  defaultProjectId: string | null;
  sidebarExpanded: boolean;
  sidebarSections: { chats: boolean; team: boolean };
  teamVersion: number;
  onboardingDismissed: boolean;
  setActiveProject: (id: string, name?: string) => void;
  setDefaultProjectId: (id: string) => void;
  toggleSidebar: () => void;
  toggleSection: (section: "chats" | "team") => void;
  bumpTeamVersion: () => void;
  dismissOnboarding: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set) => ({
      activeProjectId: null,
      activeProjectName: "Workspace",
      defaultProjectId: null,
      sidebarExpanded: true,
      sidebarSections: { chats: true, team: true },
      teamVersion: 0,
      onboardingDismissed: false,

      setActiveProject: (id, name) =>
        set(name ? { activeProjectId: id, activeProjectName: name } : { activeProjectId: id }),
      setDefaultProjectId: (id) => set({ defaultProjectId: id }),
      bumpTeamVersion: () => set((state) => ({ teamVersion: state.teamVersion + 1 })),

      toggleSidebar: () =>
        set((state) => ({ sidebarExpanded: !state.sidebarExpanded })),

      toggleSection: (section) =>
        set((state) => ({
          sidebarSections: {
            ...state.sidebarSections,
            [section]: !state.sidebarSections[section],
          },
        })),

      dismissOnboarding: () => set({ onboardingDismissed: true }),
    }),
    {
      name: "trellis-workspace",
    },
  ),
);
