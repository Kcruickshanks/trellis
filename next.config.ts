import { withWorkflow } from "workflow/next";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {};

// Enables the "use workflow" and "use step" directives + wires up WDK's
// internal /.well-known/workflow/* routes. Required for Stage 3's WDK
// orchestrator migration. See plans/its-fine-i-m-kyle-enchanted-valiant.md.
export default withWorkflow(nextConfig);
