"use client";

import { useState } from "react";

interface FAQItem {
  question: string;
  answer: string;
}

export function FAQ({ items }: { items: FAQItem[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <div className="space-y-3">
      {items.map((item, i) => {
        const isOpen = openIndex === i;
        return (
          <div
            key={i}
            className="border border-border-subtle rounded-xl bg-bg-elevated overflow-hidden"
          >
            <button
              onClick={() => setOpenIndex(isOpen ? null : i)}
              className="w-full text-left px-6 py-4 flex items-center justify-between gap-4 hover:bg-bg-surface/40 transition-colors"
              style={{ transitionDuration: "var(--duration-micro)" }}
              aria-expanded={isOpen}
            >
              <span className="text-sm font-medium text-text-primary">
                {item.question}
              </span>
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`shrink-0 text-text-secondary transition-transform ${
                  isOpen ? "rotate-180" : ""
                }`}
                style={{ transitionDuration: "var(--duration-element)" }}
              >
                <path d="M4 6l4 4 4-4" />
              </svg>
            </button>
            {isOpen && (
              <div
                className="px-6 pb-5 text-sm text-text-secondary leading-relaxed"
                style={{
                  animation:
                    "fade-in var(--duration-element) var(--ease-enter)",
                }}
              >
                {item.answer}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
