// src/lib/tools/exa.ts
import Exa from "exa-js";
import type { ContentsOptions } from "exa-js";
import type { ToolExecutor, AgentToolConfig } from "./types";

const EXA_TOOL_NAME = "exa_search";

/**
 * Maps our internal category IDs (using underscores) to the Exa SDK's
 * category values (using spaces where applicable).
 */
const CATEGORY_MAP: Record<string, string> = {
  research_paper: "research paper",
  financial_report: "financial report",
  personal_site: "personal site",
  // Pass-through values that match the SDK enum directly
  news: "news",
  company: "company",
  people: "people",
};

function toExaCategory(category: string): string {
  return CATEGORY_MAP[category] ?? category;
}

/** Tool definition passed to the LLM so it knows how to call Exa */
export const EXA_TOOL_DEFINITION = {
  name: EXA_TOOL_NAME,
  description:
    "Search the web using neural/semantic search. Finds results by meaning, not just keywords. " +
    "Best for: finding specific types of content (research papers, companies, news), " +
    "conceptual queries ('companies disrupting healthcare logistics'), " +
    "and deep research requiring multiple sources. Returns titles, URLs, and text extracts.",
  input_schema: {
    type: "object" as const,
    properties: {
      query: {
        type: "string",
        description: "The search query. Be specific and descriptive — this uses semantic search.",
      },
      numResults: {
        type: "number",
        description: "Number of results to return (1-10). Default 5.",
      },
      category: {
        type: "string",
        enum: ["research_paper", "news", "company", "personal_site", "financial_report", "people"],
        description: "Optional: filter results to a specific category.",
      },
      startPublishedDate: {
        type: "string",
        description: "Optional: only include results published after this date (ISO 8601, e.g. '2024-01-01').",
      },
    },
    required: ["query"],
  },
};

const EXA_TIMEOUT_MS = 30_000;

/**
 * Race `promise` against a composite signal. If either the caller's signal
 * or the timeout fires, reject with an AbortError and stop waiting.
 *
 * Known limitation: exa-js (v2.11) does not accept an AbortSignal, so the
 * underlying fetch continues running until natural completion — this helper
 * unblocks the caller but does NOT reclaim the socket. When Exa ships signal
 * support, replace this wrapper with native signal plumbing.
 */
function raceWithSignal<T>(
  promise: Promise<T>,
  callerSignal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<T> {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combined = callerSignal
    ? AbortSignal.any([callerSignal, timeoutSignal])
    : timeoutSignal;

  return new Promise<T>((resolve, reject) => {
    if (combined.aborted) {
      reject(abortReason(combined));
      return;
    }
    const onAbort = () => reject(abortReason(combined));
    combined.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        combined.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        combined.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

function abortReason(signal: AbortSignal): Error {
  const reason = (signal as { reason?: unknown }).reason;
  if (reason instanceof Error) return reason;
  const err = new Error("Exa search aborted");
  err.name = "AbortError";
  return err;
}

export function createExaExecutor(exaConfig?: AgentToolConfig["exaConfig"]): ToolExecutor {
  const apiKey = process.env.EXA_API_KEY;
  if (!apiKey) {
    console.warn("[exa] EXA_API_KEY is NOT set — Exa search will return errors");
    return async (toolName: string) => {
      if (toolName === EXA_TOOL_NAME) {
        return "Error: EXA_API_KEY is not configured. Exa search is unavailable.";
      }
      return `Error: Unknown tool "${toolName}"`;
    };
  }
  console.warn(`[exa] Exa client initialized (config: ${JSON.stringify(exaConfig ?? {})})`);

  const exa = new Exa(apiKey);

  return async (
    toolName: string,
    input: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<string> => {
    if (toolName !== EXA_TOOL_NAME) {
      return `Error: Unknown tool "${toolName}"`;
    }

    try {
      const query = input.query as string;
      const numResults = Math.min(Math.max(((input.numResults as number) ?? 7), 1), 10);

      // Resolve category — LLM sends underscore form, SDK expects space form
      const rawCategory = (input.category as string | undefined) ?? exaConfig?.category;
      const category = rawCategory ? toExaCategory(rawCategory) : undefined;

      const startPublishedDate = input.startPublishedDate as string | undefined;

      const contents: ContentsOptions = {
        text: { maxCharacters: 3500 },
        highlights: { numSentences: 3 },
      };

      const searchOptions: Record<string, unknown> = {
        numResults,
        type: exaConfig?.searchType ?? "auto",
        contents,
      };

      if (category) searchOptions.category = category;
      if (startPublishedDate) searchOptions.startPublishedDate = startPublishedDate;
      if (exaConfig?.includeDomains?.length) searchOptions.includeDomains = exaConfig.includeDomains;
      if (exaConfig?.excludeDomains?.length) searchOptions.excludeDomains = exaConfig.excludeDomains;

      // Use search() — searchAndContents() is deprecated in the current exa-js SDK.
      // Race the search against a 30s timeout AND the caller's cancel signal —
      // replaces the prior Promise.race that only handled timeout. See AE-F1
      // in modular-audit-findings.md § 2.1.
      const result = await raceWithSignal(
        exa.search(query, searchOptions as Parameters<typeof exa.search>[1]),
        signal,
        EXA_TIMEOUT_MS,
      );

      if (!result.results || result.results.length === 0) {
        return "No results found for this query. Try broadening your search or using different terms.";
      }

      const formatted = result.results
        .map((r, i: number) => {
          const lines = [`### Result ${i + 1}: ${r.title ?? "Untitled"}`];
          if (r.url) lines.push(`**URL:** ${r.url}`);
          if (r.publishedDate) lines.push(`**Published:** ${r.publishedDate}`);
          if (r.author) lines.push(`**Author:** ${r.author}`);

          // Access text/highlights via type-safe cast since contents shape is dynamic
          const rAny = r as Record<string, unknown>;

          const highlights = rAny.highlights;
          if (highlights && Array.isArray(highlights) && highlights.length > 0) {
            lines.push(`**Key excerpts:**`);
            for (const h of highlights as string[]) {
              lines.push(`> ${h}`);
            }
          }
          const text = rAny.text;
          if (text && typeof text === "string") {
            lines.push(`**Content:**\n${text.slice(0, 3000)}`);
          }
          return lines.join("\n");
        })
        .join("\n\n---\n\n");

      return `Found ${result.results.length} results:\n\n${formatted}`;
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Unknown error";
      return `Exa search failed: ${msg}. Try simplifying your query.`;
    }
  };
}
