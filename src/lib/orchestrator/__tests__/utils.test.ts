import { describe, it, expect } from "vitest";
import { extractJson } from "../utils";

describe("extractJson", () => {
  it("returns raw JSON unchanged", () => {
    expect(extractJson('{"verdict":"approve"}')).toBe('{"verdict":"approve"}');
  });

  it("extracts JSON from ```json fences", () => {
    const input = '```json\n{"verdict":"revise","feedback":"needs more detail"}\n```';
    expect(extractJson(input)).toBe('{"verdict":"revise","feedback":"needs more detail"}');
  });

  it("extracts JSON from plain ``` fences", () => {
    const input = '```\n{"intent":"direct"}\n```';
    expect(extractJson(input)).toBe('{"intent":"direct"}');
  });

  it("falls back to first { to last } when no fence", () => {
    const input = 'Here is the result: {"verdict":"approve"} — done.';
    expect(extractJson(input)).toBe('{"verdict":"approve"}');
  });

  it("returns raw text when no JSON found", () => {
    expect(extractJson("no json here")).toBe("no json here");
  });
});
