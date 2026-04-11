"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

interface WorkspaceState {
  activeProjectId: string | null;
  defaultProjectId: string | null;
  sidebarExpanded: boolean;
  sidebarSections: { chats: boolean; team: boolean };
  setActiveProject: (id: string) => void;
  setDefaultProjectId: (id: string) => void;
  toggleSidebar: () => void;
  toggleSection: (section: "chats" | "team") => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set) => ({
      activeProjectId: null,
      defaultProjectId: null,
      sidebarExpanded: true,
      sidebarSections: { chats: true, team: true },

      setActiveProject: (id) => set({ activeProjectId: id }),
      setDefaultProjectId: (id) => set({ defaultProjectId: id }),

      toggleSidebar: () =>
        set((state) => ({ sidebarExpanded: !state.sidebarExpanded })),

      toggleSection: (section) =>
        set((state) => ({
          sidebarSections: {
            ...state.sidebarSections,
            [section]: !state.sidebarSections[section],
          },
        })),
    }),
    {
      name: "trellis-workspace",
    },
  ),
);
