import { ChatPanel } from "@/components/chat/ChatPanel";

export default function ChatPage() {
  return (
    <div className="h-screen flex flex-col">
      {/* Simple header */}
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
          <span className="text-sm text-text-secondary">Chat</span>
        </div>
      </header>

      {/* Chat fills remaining space */}
      <div className="flex-1 min-h-0">
        <ChatPanel />
      </div>
    </div>
  );
}
