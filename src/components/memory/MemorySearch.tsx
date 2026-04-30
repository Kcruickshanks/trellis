"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Search input above the /memory library. Calm visual: sage hairline
 * border, no fill, italic placeholder. Doesn't hit the network — emits
 * debounced query strings to the parent which filters in-memory.
 *
 * 200ms debounce keeps typing fluid without flickering the list on each
 * keystroke.
 */
export interface MemorySearchProps {
  onChange: (query: string) => void;
  /** Debounce ms — default 200. */
  debounceMs?: number;
  placeholder?: string;
}

export function MemorySearch({
  onChange,
  debounceMs = 200,
  placeholder = "find a memory…",
}: MemorySearchProps) {
  const [value, setValue] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onChange(value.trim()), debounceMs);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [value, debounceMs, onChange]);

  return (
    <div className="relative" style={{ minWidth: "220px", flex: "1 1 240px" }}>
      <input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        aria-label="Find a memory"
        className="w-full transition-colors focus:outline-none"
        style={{
          fontFamily: "var(--font-body)",
          fontSize: "14px",
          fontStyle: value ? "normal" : "italic",
          color: "var(--color-text-primary)",
          background: "transparent",
          border: "none",
          borderBottom: "1px solid rgba(163,177,138,0.55)",
          padding: "6px 4px 6px 22px",
          height: "32px",
          transitionDuration: "var(--duration-micro)",
        }}
      />
      {/* Subtle leading glyph — search affordance without a button shape. */}
      <svg
        width="13"
        height="13"
        viewBox="0 0 14 14"
        aria-hidden="true"
        className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2"
        style={{ color: "#7D7168", opacity: 0.6 }}
      >
        <circle cx="6" cy="6" r="4" stroke="currentColor" strokeWidth="1.1" fill="none" />
        <path d="M9.2 9.2 L12 12" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
    </div>
  );
}
