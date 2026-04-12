import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";

// Shared markdown rendering config — used by MessageBubble and SpecialistTabContent
export const remarkPlugins = [remarkGfm];

export const markdownComponents: Components = {
  // Links open in new tab
  a: ({ children, href, ...props }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent-primary underline decoration-accent-primary/40 underline-offset-2 hover:decoration-accent-primary transition-colors"
      style={{ transitionDuration: "var(--duration-micro)" }}
      {...props}
    >
      {children}
    </a>
  ),

  // Code blocks — dark charcoal background, cream text, monospace
  pre: ({ children, ...props }) => (
    <pre
      className="my-3 rounded-xl bg-text-primary text-bg-primary px-4 py-3 text-sm leading-relaxed overflow-x-auto"
      style={{ fontFamily: "var(--font-mono)" }}
      {...props}
    >
      {children}
    </pre>
  ),

  // Inline code pill — subtle background, or pass-through for block code
  code: ({ children, className, ...props }) => {
    const isBlock = typeof className === "string" && className.startsWith("language-");
    if (isBlock) {
      return <code className={className} {...props}>{children}</code>;
    }
    return (
      <code
        className="rounded-md bg-bg-surface px-1.5 py-0.5 text-[13px] text-accent-primary"
        style={{ fontFamily: "var(--font-mono)" }}
        {...props}
      >
        {children}
      </code>
    );
  },

  // Blockquote — sage left border accent, secondary text
  blockquote: ({ children, ...props }) => (
    <blockquote
      className="my-3 border-l-4 border-accent-soft pl-4 text-text-secondary italic"
      {...props}
    >
      {children}
    </blockquote>
  ),

  // Tables — rounded container with subtle border
  table: ({ children, ...props }) => (
    <div className="my-3 overflow-x-auto rounded-lg border border-border-subtle">
      <table className="min-w-full text-sm" {...props}>
        {children}
      </table>
    </div>
  ),
  thead: ({ children, ...props }) => (
    <thead className="bg-bg-surface text-text-secondary text-xs uppercase tracking-wide" {...props}>
      {children}
    </thead>
  ),
  th: ({ children, ...props }) => (
    <th className="px-3 py-2 text-left font-medium" {...props}>{children}</th>
  ),
  td: ({ children, ...props }) => (
    <td className="px-3 py-2 border-t border-border-subtle" {...props}>{children}</td>
  ),
};
