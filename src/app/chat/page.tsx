"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { ConversationSwitcher } from "@/components/chat/ConversationSwitcher";
import { useAnonymousId } from "@/hooks/useAnonymousId";

export default function ChatPage() {
  const anonymousId = useAnonymousId();
  const [conversationId, setConversationId] = useState<string | null>(null);

  const handleNewChat = useCallback(() => {
    setConversationId(null);
  }, []);

  const handleDelete = useCallback((deletedId: string) => {
    if (conversationId === deletedId) {
      setConversationId(null);
    }
  }, [conversationId]);

  const handleConversationCreated = useCallback((id: string) => {
    setConversationId(id);
  }, []);

  return (
    <div className="h-screen flex flex-col">
      <header className="shrink-0 border-b border-border-subtle bg-bg-elevated/50 px-6 py-4">
        <div className="mx-auto max-w-3xl flex items-center justify-between">
          <a
            href="/"
            className="font-[family-name:var(--font-display)] text-xl font-semibold text-accent-primary
                       hover:opacity-80 transition-opacity"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            Trellis
          </a>

          <div className="flex items-center gap-3">
            <ConversationSwitcher
              anonymousId={anonymousId}
              currentConversationId={conversationId}
              onSelect={setConversationId}
              onNewChat={handleNewChat}
              onDelete={handleDelete}
            />
            <Link
              href="/team"
              className="rounded-lg border border-[var(--color-accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--color-accent-primary)] transition-opacity hover:opacity-70"
            >
              My Team
            </Link>
            <Link
              href="/interview"
              className="rounded-lg bg-[var(--color-accent-primary)] px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
            >
              + Add Teammate
            </Link>
          </div>
        </div>
      </header>

      <div className="flex-1 min-h-0">
        <ChatPanel
          conversationId={conversationId}
          anonymousId={anonymousId}
          onConversationCreated={handleConversationCreated}
        />
      </div>
    </div>
  );
}
