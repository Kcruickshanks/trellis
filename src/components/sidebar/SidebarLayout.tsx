"use client";

import { type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { Sidebar } from "./Sidebar";
import { WorkspacePanel } from "@/components/workspace/WorkspacePanel";

interface SidebarLayoutProps {
  children: ReactNode;
}

export function SidebarLayout({ children }: SidebarLayoutProps) {
  const expanded = useWorkspaceStore((s) => s.sidebarExpanded);
  const pathname = usePathname();

  const isChat = pathname === "/chat";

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
      <main
        key={pathname}
        className="flex-1 min-w-0 animate-[fade-in_300ms_ease]"
      >
        {children}
      </main>
      {isChat && <WorkspacePanel />}
    </div>
  );
}
