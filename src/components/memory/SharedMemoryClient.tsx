"use client";

import dynamic from "next/dynamic";

// A2 (bundle): SharedMemory is a heavy "use client" tree (framer-motion +
// MemoryProse/AgentRollupCard/MemorySearch) that fetches its data client-side.
// Lazy-loading it lets the /memory route's shell + sidebar paint first, then
// streams the memory UI in. ssr:false skips a throwaway server render of a
// component whose real content only arrives after a client fetch. This client
// boundary exists because the page that mounts it is a Server Component (it
// exports `metadata`), and ssr:false dynamics can't live in Server Components.
const SharedMemory = dynamic(
  () => import("./SharedMemory").then((m) => m.SharedMemory),
  {
    ssr: false,
    loading: () => (
      <div
        className="mx-auto px-6 pt-12"
        style={{ maxWidth: "720px" }}
        aria-busy="true"
      >
        <div className="h-9 w-48 animate-pulse rounded-md bg-border-subtle/60" />
        <div className="mt-6 h-24 w-full animate-pulse rounded-lg bg-border-subtle/40" />
      </div>
    ),
  },
);

export function SharedMemoryClient() {
  return <SharedMemory />;
}
