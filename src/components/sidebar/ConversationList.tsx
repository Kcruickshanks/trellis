"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { SkeletonLine } from "@/components/ui/Skeleton";

interface ConversationItem {
  id: string;
  title: string | null;
  updatedAt: string;
}

const MAX_VISIBLE = 5;

interface ConversationListProps {
  /**
   * Sprint 3: optional override for which project's conversations to list.
   * Defaults to the workspace store's activeProjectId so existing call sites
   * keep their behavior. The new sidebar IA passes a fixed `projectId` per
   * expanded project so each disclosure shows its own list.
   */
  projectId?: string;
}

export function ConversationList(props: ConversationListProps = {}) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-2 px-2 py-1">
          <SkeletonLine className="h-3 w-[80%]" />
          <SkeletonLine className="h-3 w-[60%]" />
          <SkeletonLine className="h-3 w-[70%]" />
        </div>
      }
    >
      <ConversationListInner projectIdOverride={props.projectId} />
    </Suspense>
  );
}

function ConversationListInner({ projectIdOverride }: { projectIdOverride?: string }) {
  const storeActiveProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const defaultProjectId = useWorkspaceStore((s) => s.defaultProjectId);
  // Per-disclosure render uses its own projectId; legacy single-list use
  // (no prop passed) keeps reading the active project from the store.
  const activeProjectId = projectIdOverride ?? storeActiveProjectId;
  // Bumped by the SSE processor when a new conversation is created
  // (conversation_id event) or a Haiku-generated title arrives
  // (decomposition event). Watching this means the sidebar updates live
  // without requiring a page refresh — fixes the "chats stay as
  // 'New conversation' until I reload" UX gap.
  const conversationListVersion = useWorkspaceStore((s) => s.conversationListVersion);
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeConvId = searchParams.get("id");

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const fetchConversations = useCallback(async () => {
    if (!activeProjectId) return;
    try {
      const isDefault = activeProjectId === defaultProjectId;
      const url = `/api/conversations?projectId=${activeProjectId}${isDefault ? "&includeUnassigned=true" : ""}`;
      const res = await fetch(url);
      if (!res.ok) return;
      const data = await res.json();
      setConversations(
        (data.conversations ?? []).map((c: Record<string, unknown>) => ({
          id: c.id as string,
          title: c.title as string | null,
          updatedAt: c.updatedAt as string,
        })),
      );
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [activeProjectId, defaultProjectId]);

  useEffect(() => {
    fetchConversations();
    // `conversationListVersion` is intentionally in the dep array even
    // though `fetchConversations` doesn't reference it — a bump from the
    // SSE processor should trigger a fresh fetch. React's linter would
    // remove it as "unused"; we want exactly the opposite.
  }, [fetchConversations, conversationListVersion]);

  function handleClick(convId: string) {
    router.push(`/chat?id=${convId}`);
  }

  function handleNewChat() {
    router.push("/chat");
  }

  async function handleDelete(convId: string, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await fetch(`/api/conversations/${convId}`, { method: "DELETE" });
      toast.success("Conversation deleted");
      if (convId === activeConvId) {
        router.push("/chat");
      }
      fetchConversations();
    } catch {
      toast.error("Failed to delete conversation");
    }
  }

  const visible = showAll ? conversations : conversations.slice(0, MAX_VISIBLE);
  const hasMore = conversations.length > MAX_VISIBLE;

  if (loading) {
    return (
      <div className="flex flex-col gap-2 px-2 py-1">
        <SkeletonLine className="h-3 w-[80%]" />
        <SkeletonLine className="h-3 w-[60%]" />
        <SkeletonLine className="h-3 w-[70%]" />
      </div>
    );
  }

  if (conversations.length === 0) {
    return (
      <button
        onClick={handleNewChat}
        className="w-full px-2 py-1.5 text-left text-xs text-accent-primary font-medium hover:bg-bg-surface rounded transition-colors"
        style={{ transitionDuration: "var(--duration-micro)" }}
      >
        + Start a new chat
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-px">
      {visible.map((conv) => (
        <button
          key={conv.id}
          onClick={() => handleClick(conv.id)}
          onMouseEnter={() => setHoveredId(conv.id)}
          onMouseLeave={() => setHoveredId(null)}
          aria-current={conv.id === activeConvId ? "page" : undefined}
          className={`group flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
            conv.id === activeConvId
              ? "bg-accent-primary text-white"
              : "text-text-primary hover:bg-bg-surface"
          }`}
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          <span className="truncate min-w-0">
            {conv.title ?? "New conversation"}
          </span>
          {hoveredId === conv.id && conv.id !== activeConvId && (
            <span
              onClick={(e) => handleDelete(conv.id, e)}
              className="shrink-0 ml-1 text-text-secondary hover:text-accent-energy text-[10px] cursor-pointer"
              aria-label="Delete conversation"
            >
              ✕
            </span>
          )}
        </button>
      ))}

      {hasMore && !showAll && (
        <button
          onClick={() => setShowAll(true)}
          className="px-2 py-1 text-[11px] text-text-secondary hover:text-text-primary transition-colors"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          View all ({conversations.length})
        </button>
      )}

      {showAll && hasMore && (
        <button
          onClick={() => setShowAll(false)}
          className="px-2 py-1 text-[11px] text-text-secondary hover:text-text-primary transition-colors"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          Show less
        </button>
      )}
    </div>
  );
}
