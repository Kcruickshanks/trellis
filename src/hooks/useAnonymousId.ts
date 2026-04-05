"use client";

import { useState, useEffect } from "react";
import { uuid } from "@/lib/uuid";

const STORAGE_KEY = "trellis-anonymous-id";

/**
 * Returns a stable anonymous user ID.
 * Generated once and stored in localStorage.
 * Sent as X-Anonymous-Id header on API calls.
 *
 * Returns "" during SSR and the first client render (until useEffect runs).
 * This ensures server and client HTML match, avoiding hydration errors.
 */
export function useAnonymousId(): string {
  const [id, setId] = useState("");

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      setId(stored);
    } else {
      const newId = uuid();
      localStorage.setItem(STORAGE_KEY, newId);
      setId(newId);
    }
  }, []);

  return id;
}
