import { describe, it, expect, vi, afterEach } from "vitest";
import {
  MODEL_TRAINING_CUTOFFS,
  DEFAULT_TRAINING_CUTOFF,
  getTrainingCutoff,
  formatCurrentDate,
  monthsSinceCutoff,
} from "../model-cutoffs";

describe("MODEL_TRAINING_CUTOFFS", () => {
  it("includes Sonnet 4 and Haiku 4.5 with reliable knowledge cutoffs", () => {
    expect(MODEL_TRAINING_CUTOFFS["claude-sonnet-4-20250514"]).toBe("January 2025");
    expect(MODEL_TRAINING_CUTOFFS["claude-haiku-4-5-20251001"]).toBe("February 2025");
  });

  it("default cutoff matches the earliest active model's reliable cutoff", () => {
    expect(DEFAULT_TRAINING_CUTOFF).toBe("January 2025");
  });
});

describe("getTrainingCutoff", () => {
  it("returns the mapped cutoff for known models", () => {
    expect(getTrainingCutoff("claude-sonnet-4-20250514")).toBe("January 2025");
    expect(getTrainingCutoff("claude-haiku-4-5-20251001")).toBe("February 2025");
  });

  it("falls back to DEFAULT_TRAINING_CUTOFF for unknown models", () => {
    expect(getTrainingCutoff("claude-unknown-future-model")).toBe(DEFAULT_TRAINING_CUTOFF);
    expect(getTrainingCutoff("")).toBe(DEFAULT_TRAINING_CUTOFF);
  });
});

describe("formatCurrentDate", () => {
  it("formats a date as 'Weekday, Month DD, YYYY'", () => {
    // 2026-04-25 was a Saturday
    const date = new Date(Date.UTC(2026, 3, 25, 12, 0, 0));
    const formatted = formatCurrentDate(date);
    expect(formatted).toBe("Saturday, April 25, 2026");
  });

  it("includes day-of-week, full month name, day, and year", () => {
    // 2025-01-15 was a Wednesday
    const date = new Date(Date.UTC(2025, 0, 15, 12, 0, 0));
    const formatted = formatCurrentDate(date);
    expect(formatted).toMatch(/^[A-Z][a-z]+, [A-Z][a-z]+ \d{1,2}, \d{4}$/);
    expect(formatted).toContain("Wednesday");
    expect(formatted).toContain("January");
    expect(formatted).toContain("2025");
  });

  it("is deterministic — same input → same output", () => {
    const date = new Date(Date.UTC(2026, 3, 25, 12, 0, 0));
    expect(formatCurrentDate(date)).toBe(formatCurrentDate(date));
  });
});

describe("monthsSinceCutoff", () => {
  it("computes months between January 2025 and April 2026 = 15", () => {
    const date = new Date(Date.UTC(2026, 3, 25, 12, 0, 0));
    expect(monthsSinceCutoff(date, "January 2025")).toBe(15);
  });

  it("computes months between February 2025 and April 2026 = 14", () => {
    const date = new Date(Date.UTC(2026, 3, 25, 12, 0, 0));
    expect(monthsSinceCutoff(date, "February 2025")).toBe(14);
  });

  it("returns 0 when current date is at or before cutoff", () => {
    const sameMonth = new Date(Date.UTC(2025, 0, 15, 12, 0, 0));
    expect(monthsSinceCutoff(sameMonth, "January 2025")).toBe(0);

    const beforeCutoff = new Date(Date.UTC(2024, 11, 1, 12, 0, 0));
    expect(monthsSinceCutoff(beforeCutoff, "January 2025")).toBe(0);
  });

  it("is case-insensitive on month names", () => {
    const date = new Date(Date.UTC(2026, 3, 25, 12, 0, 0));
    expect(monthsSinceCutoff(date, "january 2025")).toBe(15);
    expect(monthsSinceCutoff(date, "JANUARY 2025")).toBe(15);
  });

  it("returns 0 on malformed cutoff labels (defensive)", () => {
    // Suppress the expected warn to keep test output clean.
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const date = new Date(Date.UTC(2026, 3, 25, 12, 0, 0));
    expect(monthsSinceCutoff(date, "")).toBe(0);
    expect(monthsSinceCutoff(date, "2025")).toBe(0);
    expect(monthsSinceCutoff(date, "Jan-2025")).toBe(0);
    expect(monthsSinceCutoff(date, "Notamonth 2025")).toBe(0);
    warnSpy.mockRestore();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
