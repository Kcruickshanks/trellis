"use client";

import { type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { Sidebar } from "./Sidebar";

// A2 (bundle): the workspace panel only renders on /chat and /project/*, but
// SidebarLayout wraps EVERY page — so a static import dragged the panel's tree
// (TaskPanel, SpecialistTabContent → react-markdown, framer-motion) into the
// initial JS of team/settings/memory too. Lazy-loading splits it into its own
// chunk fetched only when the panel actually mounts, and defers it behind the
// message stream on /chat. ssr:false because it's purely client interactive
// (Zustand panel-store, window/document drag handlers); loading:null avoids a
// layout-shift placeholder since the panel animates from width:0 anyway.
const WorkspacePanel = dynamic(
  () => import("@/components/workspace/WorkspacePanel").then((m) => m.WorkspacePanel),
  { ssr: false, loading: () => null },
);

interface SidebarLayoutProps {
  children: ReactNode;
}

export function SidebarLayout({ children }: SidebarLayoutProps) {
  const expanded = useWorkspaceStore((s) => s.sidebarExpanded);
  const pathname = usePathname();

  // Sprint 3: workspace panel mounts on /chat AND on /project/[id] so the
  // panel can dock open from the editorial homepage. Panel content stays
  // chat-scoped in v1 — when no chat is active, TaskPanel's existing
  // EmptyState ("Task briefs will appear here when your team starts working")
  // covers the empty case naturally. Project-scoped panel content is a
  // Sprint 3.5 follow-up.
  const showWorkspacePanel =
    pathname === "/chat" || pathname.startsWith("/project/");

  return (
    <div className="flex h-screen overflow-hidden">
      <aside
        role="navigation"
        aria-label="Sidebar"
        className="shrink-0 border-r border-border-subtle bg-bg-elevated transition-all"
        style={{
          width: expanded ? 220 : 56,
          transitionDuration: "var(--duration-element)",
          transitionTimingFunction: "var(--ease-default)",
        }}
      >
        <Sidebar />
      </aside>
      {/*
        `<main>` is the canonical scroll container for SidebarLayout pages.
        Pages render their normal block content; if content exceeds viewport
        height, `<main>` scrolls. Eliminates the per-page footgun where
        forgetting `h-full overflow-y-auto` on a page root silently clips
        content (the bug Kyle hit on /settings before this fix). Pages that
        manage their own internal scroll (e.g., /chat's message area) still
        work — their `h-full` content fits inside `<main>` exactly, so
        `<main>` itself never overflows in that case.
      */}
      <main
        key={pathname}
        className="flex-1 min-w-0 overflow-y-auto animate-[fade-in_300ms_ease]"
      >
        {children}
      </main>
      {showWorkspacePanel && <WorkspacePanel />}
    </div>
  );
}
