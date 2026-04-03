"use client";

import { useState } from "react";
import { uuid } from "@/lib/uuid";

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

    const newId = uuid();
    localStorage.setItem(STORAGE_KEY, newId);
    return newId;
  });

  return id;
}
