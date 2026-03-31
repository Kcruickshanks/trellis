"use client";

import { useState, useEffect, useRef } from "react";

interface ConversationItem {
  id: string;
  title: string | null;
  updatedAt: string;
}

interface ConversationSwitcherProps {
  anonymousId: string;
  currentConversationId: string | null;
  onSelect: (conversationId: string) => void;
  onNewChat: () => void;
  onDelete: (conversationId: string) => void;
}

export function ConversationSwitcher({
  anonymousId,
  currentConversationId,
  onSelect,
  onNewChat,
  onDelete,
}: ConversationSwitcherProps) {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function load() {
      if (!anonymousId) return;
      try {
        const res = await fetch("/api/conversations", {
          headers: { "X-Anonymous-Id": anonymousId },
        });
        if (res.ok) {
          const data = await res.json();
          setConversations(data.conversations);
        }
      } catch {
        // Silently fail — empty list is fine
      }
    }
    load();
  }, [anonymousId, currentConversationId]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  async function handleDelete(e: React.MouseEvent, convId: string) {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/conversations/${convId}`, {
        method: "DELETE",
        headers: { "X-Anonymous-Id": anonymousId },
      });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== convId));
        onDelete(convId);
      }
    } catch {
      // Silently fail
    }
  }

  const currentTitle =
    conversations.find((c) => c.id === currentConversationId)?.title ??
    (currentConversationId ? "Chat" : "Conversations");

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary
                   transition-colors px-2 py-1 rounded-lg hover:bg-bg-surface"
        style={{ transitionDuration: "var(--duration-micro)" }}
      >
        <span className="max-w-[200px] truncate">{currentTitle}</span>
        <span className="text-xs opacity-60">▼</span>
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 mt-1 w-64 max-h-80 overflow-y-auto
                        bg-bg-elevated border border-border-subtle rounded-xl shadow-lg z-50">
          {/* New Chat option */}
          <button
            onClick={() => { onNewChat(); setIsOpen(false); }}
            className="w-full text-left px-3 py-2.5 text-sm font-medium text-accent-primary
                       hover:bg-bg-surface transition-colors"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            + New Chat
          </button>

          {conversations.length > 0 && (
            <div className="border-t border-border-subtle" />
          )}

          {conversations.length === 0 && (
            <p className="text-xs text-text-secondary px-3 py-2">No previous chats</p>
          )}

          {conversations.map((conv) => (
            <div key={conv.id} className="group flex items-center">
              <button
                onClick={() => { onSelect(conv.id); setIsOpen(false); }}
                className={`flex-1 min-w-0 text-left px-3 py-2.5 text-sm transition-colors
                  ${conv.id === currentConversationId
                    ? "bg-bg-surface text-text-primary font-medium"
                    : "text-text-secondary hover:bg-bg-surface hover:text-text-primary"
                  }`}
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                <span className="block truncate">{conv.title ?? "Untitled"}</span>
              </button>
              <button
                onClick={(e) => handleDelete(e, conv.id)}
                className="opacity-0 group-hover:opacity-100 pr-3 py-2.5 text-text-secondary
                           hover:text-red-500 transition-opacity text-xs shrink-0"
                style={{ transitionDuration: "var(--duration-micro)" }}
                aria-label="Delete conversation"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
