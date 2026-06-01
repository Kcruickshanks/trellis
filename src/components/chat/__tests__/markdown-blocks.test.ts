/**
 * Unit tests for the streaming-markdown block splitter (B2).
 *
 * Adaptive reveal (B1) alone still janks if every animation frame re-parses a
 * 10KB markdown document. Markdown is block-structured: once a paragraph /
 * heading / fenced-code block is followed by a blank line it never changes —
 * only the final block keeps growing as text streams in. `splitMarkdownBlocks`
 * cuts the document at top-level blank-line boundaries (respecting fenced code
 * blocks, which may contain blank lines) so the renderer can memoize each
 * completed block by its byte-stable content and re-parse only the tail.
 *
 * The load-bearing property is STABILITY: a block, once completed, must have
 * identical content no matter how much more text arrives after it. That's what
 * lets React.memo skip re-rendering it.
 */

import { describe, it, expect } from "vitest";
import { splitMarkdownBlocks } from "../markdown-blocks";

describe("markdown-blocks — splitMarkdownBlocks", () => {
  it("returns no blocks for empty or whitespace-only input", () => {
    expect(splitMarkdownBlocks("")).toEqual([]);
    expect(splitMarkdownBlocks("   \n  \n")).toEqual([]);
  });

  it("returns a single block for one paragraph", () => {
    expect(splitMarkdownBlocks("Just one paragraph.")).toEqual([
      "Just one paragraph.",
    ]);
  });

  it("splits two paragraphs on the blank line between them", () => {
    expect(splitMarkdownBlocks("First para.\n\nSecond para.")).toEqual([
      "First para.",
      "Second para.",
    ]);
  });

  it("collapses runs of multiple blank lines into a single boundary", () => {
    expect(splitMarkdownBlocks("A\n\n\n\nB")).toEqual(["A", "B"]);
  });

  it("ignores leading and trailing blank lines (no empty blocks)", () => {
    expect(splitMarkdownBlocks("\n\nA\n\nB\n\n")).toEqual(["A", "B"]);
  });

  it("keeps a fenced code block whole even when it contains blank lines", () => {
    const code = "```js\nconst a = 1;\n\nconst b = 2;\n```";
    expect(splitMarkdownBlocks(code)).toEqual([code]);
  });

  it("separates a fenced code block from a following paragraph", () => {
    const md = "```\ncode\n```\n\nAfter the code.";
    expect(splitMarkdownBlocks(md)).toEqual(["```\ncode\n```", "After the code."]);
  });

  it("treats an unterminated fence (mid-stream) as one growing block", () => {
    // While a code block is still streaming, its closing fence hasn't arrived
    // yet — everything from the opening fence onward is the single tail block.
    const partial = "Intro line.\n\n```python\nprint('hi')\n\nprint('still going')";
    expect(splitMarkdownBlocks(partial)).toEqual([
      "Intro line.",
      "```python\nprint('hi')\n\nprint('still going')",
    ]);
  });

  it("preserves leading indentation (indented code stays code, not a paragraph)", () => {
    expect(splitMarkdownBlocks("    indented code line")).toEqual([
      "    indented code line",
    ]);
  });

  it("keeps completed blocks byte-stable as more text streams in (the memo property)", () => {
    const partial = splitMarkdownBlocks("Para one.\n\nPara two is growing");
    const later = splitMarkdownBlocks(
      "Para one.\n\nPara two is growing more, and a new bit.\n\nPara three.",
    );
    // The first completed block is identical across both snapshots.
    expect(partial[0]).toBe("Para one.");
    expect(later[0]).toBe("Para one.");
    expect(partial[0]).toBe(later[0]);
  });
});
