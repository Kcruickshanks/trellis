import { withWorkflow } from "workflow/next";
import withBundleAnalyzer from "@next/bundle-analyzer";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {};

// ⚠️ DO NOT add `experimental.optimizePackageImports` here.
// It changes Next's server-chunk bundling such that exa-js → cross-fetch →
// node-fetch's CommonJS `require("stream")` gets emitted into the WDK's
// `node:vm` workflow bundle, where `require` is undefined. Result:
// "ReferenceError: require is not defined" at workflow MODULE INIT, which
// fails EVERY orchestrator run (even a plain greeting that never touches Exa)
// before loadRunContext even executes — the user just sees the chat hang.
// The marginal framer-motion barrel trim is not worth breaking the engine.
// (A2 bundle wins now come only from the WDK-safe client-side lazy-loads:
//  SidebarLayout's WorkspacePanel + memory/page's SharedMemoryClient.)

// Bundle treemap, opt-in only. `ANALYZE=true npm run build` writes the
// client/server chunk report — use it to confirm the WorkspacePanel + memory
// lazy-loads keep framer-motion/react-markdown off the initial chat chunk.
// Disabled (the default / every deploy) it is a pure passthrough.
const withAnalyzer = withBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

// PLUGIN ORDER IS LOAD-BEARING: `withWorkflow` returns a config *function*
// `(phase, ctx) => config` and sets up the workflow VM bundle + loaders, so it
// MUST be the OUTERMOST wrapper. `withBundleAnalyzer` Object.assigns the config
// it receives — wrapping withWorkflow's function would strip the workflow setup
// when ANALYZE=true. So: analyzer augments the plain object, withWorkflow wraps
// the result. withWorkflow enables the "use workflow"/"use step" directives +
// WDK /.well-known/workflow/* routes (Stage 3 orchestrator migration; see
// plans/its-fine-i-m-kyle-enchanted-valiant.md).
export default withWorkflow(withAnalyzer(nextConfig));
