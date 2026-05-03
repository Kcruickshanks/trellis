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
  /**
   * Counter bumped whenever the sidebar conversation list may be stale —
   * a new conversation was just created mid-stream, or the decomposition
   * event delivered a fresh Haiku-generated title for an existing
   * conversation. ConversationList reads this as a useEffect dep and
   * re-fetches `/api/conversations` when it changes. Cheap: 1 small GET
   * per new run; removes the "chats stay as 'New conversation' until
   * refresh" UX gap.
   */
  conversationListVersion: number;
  /**
   * Sprint 3: counter bumped when the sidebar's projects list may be stale —
   * a new project was just created via the creation drawer, or a project was
   * renamed/deleted. The sidebar's Projects section reads this as a useEffect
   * dep and re-fetches `/api/projects`. Same shape as `conversationListVersion`.
   */
  projectListVersion: number;
  onboardingDismissed: boolean;
  setActiveProject: (id: string, name?: string) => void;
  setDefaultProjectId: (id: string) => void;
  toggleSidebar: () => void;
  toggleSection: (section: "chats" | "team") => void;
  bumpTeamVersion: () => void;
  bumpConversationList: () => void;
  bumpProjectList: () => void;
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
      conversationListVersion: 0,
      projectListVersion: 0,
      onboardingDismissed: false,

      setActiveProject: (id, name) =>
        set(name ? { activeProjectId: id, activeProjectName: name } : { activeProjectId: id }),
      setDefaultProjectId: (id) => set({ defaultProjectId: id }),
      bumpTeamVersion: () => set((state) => ({ teamVersion: state.teamVersion + 1 })),
      bumpConversationList: () =>
        set((state) => ({ conversationListVersion: state.conversationListVersion + 1 })),
      bumpProjectList: () =>
        set((state) => ({ projectListVersion: state.projectListVersion + 1 })),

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
