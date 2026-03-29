"use client";

import { useState, useRef, useCallback } from "react";

interface MessageInputProps {
  onSend: (message: string) => void;
  disabled?: boolean;
}

export function MessageInput({ onSend, disabled }: MessageInputProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSubmit = useCallback(() => {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue("");
    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [value, disabled, onSend]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // Auto-resize textarea as user types
  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setValue(e.target.value);
    const el = e.target;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };

  return (
    <div className="border-t border-border-subtle bg-bg-elevated/50 px-4 py-4">
      <div className="mx-auto max-w-3xl flex items-end gap-3">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder="Send a message to your team..."
          rows={1}
          className="flex-1 resize-none rounded-xl border border-border-subtle bg-bg-primary
                     px-4 py-3 text-text-primary placeholder:text-text-secondary/60
                     focus:outline-none focus:ring-2 focus:ring-accent-primary/20 focus:border-accent-primary/40
                     disabled:opacity-50 font-[family-name:var(--font-body)]"
        />
        <button
          onClick={handleSubmit}
          disabled={disabled || !value.trim()}
          className="shrink-0 rounded-xl bg-accent-primary px-5 py-3 text-sm font-medium
                     text-bg-primary transition-opacity hover:opacity-90
                     disabled:opacity-40 disabled:cursor-not-allowed"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          Send
        </button>
      </div>
    </div>
  );
}
