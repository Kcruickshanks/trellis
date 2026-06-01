/**
 * Streaming-markdown block splitter (B2).
 *
 * Splits a markdown document into top-level blocks at blank-line boundaries so
 * a renderer can memoize completed blocks (byte-stable once followed by a
 * blank line) and re-parse only the growing tail. Fenced code blocks are kept
 * whole because they may legitimately contain blank lines.
 *
 * Pure + import-free so it can be unit tested without a DOM (the React wrapper
 * that consumes it, `MemoizedMarkdown`, is thin glue validated on preview).
 *
 * Known limitation: an *indented* (4-space) code block that contains a blank
 * line is split into separate blocks — a minor cosmetic edge. Fenced code
 * (the common case) is handled correctly. Loose lists (blank lines between
 * items) likewise render as adjacent lists; acceptable for streaming chat.
 */

/** Matches the start of a fenced code block: 3+ backticks or 3+ tildes,
 *  optionally indented, optionally followed by an info string. */
const FENCE_RE = /^\s*(`{3,}|~{3,})/;

export function splitMarkdownBlocks(content: string): string[] {
  const lines = content.split("\n");
  const blocks: string[] = [];
  let current: string[] = [];
  let inFence = false;
  let fenceChar = "";

  const flush = () => {
    if (current.length > 0) {
      blocks.push(current.join("\n"));
      current = [];
    }
  };

  for (const line of lines) {
    const fenceMatch = line.match(FENCE_RE);

    if (fenceMatch) {
      const marker = fenceMatch[1][0]; // "`" or "~"
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
      } else if (marker === fenceChar) {
        inFence = false;
        fenceChar = "";
      }
      // Either way the fence line is part of the current block.
      current.push(line);
      continue;
    }

    if (inFence) {
      // Inside a fence, blank lines belong to the code block.
      current.push(line);
      continue;
    }

    // Outside a fence, a blank line is a block boundary.
    if (line.trim() === "") {
      flush();
    } else {
      current.push(line);
    }
  }

  flush();
  return blocks;
}
