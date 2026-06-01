import { memo } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";
import { splitMarkdownBlocks } from "./markdown-blocks";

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

/**
 * A single markdown block, memoized by its raw content. While a message
 * streams, every completed block (all but the growing tail) has byte-stable
 * content, so React.memo skips re-parsing it on each animation frame — only
 * the tail re-parses. This is what keeps the adaptive reveal (B1) from janking
 * on long outputs.
 */
const MarkdownBlock = memo(function MarkdownBlock({ content }: { content: string }) {
  return (
    <Markdown remarkPlugins={remarkPlugins} components={markdownComponents}>
      {content}
    </Markdown>
  );
});

/**
 * Block-memoized markdown renderer (B2). Drop-in for
 * `<Markdown remarkPlugins={remarkPlugins} components={markdownComponents}>`
 * that splits the document into top-level blocks and renders each through a
 * memoized <Markdown>. A streaming document re-parses only its final (growing)
 * block per frame instead of the whole thing, while keeping identical styling
 * (same shared plugins + components).
 */
export function MemoizedMarkdown({ content }: { content: string }) {
  const blocks = splitMarkdownBlocks(content);
  return (
    <>
      {/* Index keys are correct here: the stream is append-only, so a given
          index always maps to the same logical block — only the final (tail)
          block's content changes as it grows, then freezes when the next block
          starts. A content-derived key would be WRONG: it would remount the
          growing tail every frame, defeating the per-block memo. */}
      {blocks.map((block, i) => (
        <MarkdownBlock key={i} content={block} />
      ))}
    </>
  );
}
