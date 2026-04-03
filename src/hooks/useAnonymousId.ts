"use client";

import { useState } from "react";

const STORAGE_KEY = "trellis-anonymous-id";

/**
 * Returns a stable anonymous user ID.
 * Generated once and stored in localStorage.
 * Sent as X-Anonymous-Id header on API calls.
 */
export function useAnonymousId(): string {
  const [id] = useState(() => {
    if (typeof window === "undefined") return "";

    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return stored;

    const newId = typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(16)))
          .map((b, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0"))
          .join("");
    localStorage.setItem(STORAGE_KEY, newId);
    return newId;
  });

  return id;
}
