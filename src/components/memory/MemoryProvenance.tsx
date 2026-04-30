"use client";

/**
 * Inline italic provenance line under each memory paragraph on /memory.
 *
 * Precedence (first available wins; if none, render nothing):
 *   1. contextQualifier — render verbatim ("for blog writing",
 *      "professional identity", "from Alex's lithium battery research").
 *   2. projectName — "from your work in {projectName}".
 *   3. conversationId + createdAt — "from a conversation {relativeDate}".
 *   4. Else: graceful absence.
 *
 * Voice: no taxonomy words ("category", "type", "tier"), no "I remembered,"
 * no quote characters around the content. The `↳` mark reads as a soft
 * footnote, not a UI badge.
 */
export interface ProvenanceProps {
  contextQualifier?: string | null;
  projectName?: string | null;
  conversationId?: string | null;
  createdAt?: string | null;
}

export function MemoryProvenance({
  contextQualifier,
  projectName,
  conversationId,
  createdAt,
}: ProvenanceProps) {
  const line = formatProvenance({ contextQualifier, projectName, conversationId, createdAt });
  if (!line) return null;

  return (
    <p
      style={{
        fontFamily: "var(--font-body)",
        fontStyle: "italic",
        fontSize: "11.5px",
        color: "#7D7168",
        margin: "2px 0 0 0.5em",
        opacity: 0.92,
        lineHeight: 1.4,
      }}
    >
      <span aria-hidden="true" style={{ marginRight: "0.4em", opacity: 0.7 }}>↳</span>
      {line}
    </p>
  );
}

export function formatProvenance({
  contextQualifier,
  projectName,
  conversationId,
  createdAt,
}: ProvenanceProps): string | null {
  const trimmed = contextQualifier?.trim();
  if (trimmed) return trimmed;
  if (projectName?.trim()) return `from your work in ${projectName.trim()}`;
  if (conversationId && createdAt) {
    const rel = relativeDate(createdAt);
    if (rel) return `from a conversation ${rel}`;
  }
  return null;
}

/**
 * Short, warm relative date for provenance lines. Returns null if the input
 * is unparseable.
 *
 *   "yesterday" / "today"
 *   "last week" / "this week"
 *   "in March" / "in late March"
 *   "in March 2025" — when the year differs from the current year
 */
export function relativeDate(iso: string, now: Date = new Date()): string | null {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return null;
  const then = new Date(ts);
  const diffMs = now.getTime() - then.getTime();
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffDays < 0) return "just now";
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return "this week";
  if (diffDays < 14) return "last week";
  if (diffDays < 30) return "earlier this month";

  const month = then.toLocaleString("en-US", { month: "long" });
  const sameYear = then.getFullYear() === now.getFullYear();
  if (sameYear) return `in ${month}`;
  return `in ${month} ${then.getFullYear()}`;
}
