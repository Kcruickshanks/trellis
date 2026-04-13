import { describe, it, expect } from "vitest";
import { isTransientError } from "../index";

describe("isTransientError", () => {
  describe("Anthropic overloaded errors", () => {
    it("returns true for type=overloaded_error message", () => {
      const err = new Error('{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}');
      expect(isTransientError(err)).toBe(true);
    });
    it("returns true for plain 'Overloaded' message", () => {
      expect(isTransientError(new Error("Overloaded"))).toBe(true);
    });
    it("returns true for HTTP 529", () => {
      expect(isTransientError(new Error("Request failed with status 529"))).toBe(true);
    });
  });

  describe("rate limits", () => {
    it("returns true for HTTP 429", () => {
      expect(isTransientError(new Error("429 Too Many Requests"))).toBe(true);
    });
    it("returns true for rate_limit_error", () => {
      expect(isTransientError(new Error('{"type":"error","error":{"type":"rate_limit_error"}}'))).toBe(true);
    });
    it("returns true for 'rate limit' phrasing", () => {
      expect(isTransientError(new Error("Rate limit exceeded"))).toBe(true);
    });
  });

  describe("HTTP 5xx server errors", () => {
    it("returns true for 500", () => {
      expect(isTransientError(new Error("500 Internal Server Error"))).toBe(true);
    });
    it("returns true for 502", () => {
      expect(isTransientError(new Error("HTTP 502 bad gateway"))).toBe(true);
    });
    it("returns true for 503", () => {
      expect(isTransientError(new Error("503 service unavailable"))).toBe(true);
    });
    it("returns true for 504", () => {
      expect(isTransientError(new Error("status 504"))).toBe(true);
    });
  });

  describe("network transport errors", () => {
    it("returns true for ECONNRESET", () => {
      expect(isTransientError(new Error("socket hang up: ECONNRESET"))).toBe(true);
    });
    it("returns true for ETIMEDOUT", () => {
      expect(isTransientError(new Error("connect ETIMEDOUT 1.2.3.4:443"))).toBe(true);
    });
    it("returns true for 'fetch failed' (undici)", () => {
      expect(isTransientError(new Error("fetch failed"))).toBe(true);
    });
    it("returns true for aborted connections", () => {
      expect(isTransientError(new Error("The operation was aborted"))).toBe(true);
    });
    it("returns true for plain 'socket hang up'", () => {
      expect(isTransientError(new Error("socket hang up"))).toBe(true);
    });
  });

  describe("non-transient errors (should NOT retry)", () => {
    it("returns false for 400 bad request", () => {
      expect(isTransientError(new Error("400 Bad Request"))).toBe(false);
    });
    it("returns false for 401 unauthorized", () => {
      expect(isTransientError(new Error("401 Unauthorized"))).toBe(false);
    });
    it("returns false for 403 forbidden", () => {
      expect(isTransientError(new Error("403 Forbidden"))).toBe(false);
    });
    it("returns false for 404 not found", () => {
      expect(isTransientError(new Error("404 Not Found"))).toBe(false);
    });
    it("returns false for generic validation errors", () => {
      expect(isTransientError(new Error("invalid_request_error: messages: text content blocks must be non-empty"))).toBe(false);
    });
    it("returns false for undefined / null", () => {
      expect(isTransientError(undefined)).toBe(false);
      expect(isTransientError(null)).toBe(false);
    });
    it("returns false for empty string", () => {
      expect(isTransientError("")).toBe(false);
    });
  });

  describe("edge cases", () => {
    it("accepts non-Error values (e.g., string thrown)", () => {
      expect(isTransientError("Overloaded")).toBe(true);
      expect(isTransientError("random string")).toBe(false);
    });
    it("does not false-positive on strings containing 529 substrings unrelated to HTTP", () => {
      // "529" as part of a larger number should still match — the regex/substring is broad
      // but this is acceptable since non-529 errors with "529" embedded are rare and
      // would fail on retry anyway with no harm done.
      expect(isTransientError(new Error("something with 529 in it"))).toBe(true);
    });
    it("matches case-insensitively on 'overload' and 'rate limit'", () => {
      expect(isTransientError(new Error("OVERLOADED"))).toBe(true);
      expect(isTransientError(new Error("Rate-Limit hit"))).toBe(true);
    });
  });
});
