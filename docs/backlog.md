# Trellis Backlog

Everything we've found that needs attention — bugs, missing features, and UX gaps. One list, easy to scan.

---

## Known Issues

Bugs and unexpected behavior found during testing.

### 1. Follow-ups don't route back to the previous agent

**Found:** 2026-03-30 (Phase 4 testing)

**What happened:** User asked Casey to proofread text. Then said "make it shorter." Haiku classified the follow-up as "direct" and routed to Trellis, which compressed the explanation instead of shortening the corrected text.

**What should happen:** Follow-ups after an agent response should route back to that agent (or at least include context about what was just worked on). "Make it shorter" means "shorten the text you just worked on," not "give me a shorter explanation."

**Where to fix:** `src/lib/orchestrator/router.ts` — the router needs awareness of which agent last responded. May also need the orchestrator to pass "last agent" context to the router. Likely needs Phase 5 persistence to track conversation state properly.

**Severity:** Medium — affects conversational flow with agents

---

## Feature Gaps

Capabilities that don't exist yet but will be needed.

### 1. Agents need tool use (web search, APIs)

**Found:** 2026-03-30 (Phase 4 testing)

**Why it matters:** The product promises "research → write → review" but Riley can only research from Claude's training data. Users asking about current events, trends, or real-time information (e.g., "what's the weather?") get a dead end. This will be the first thing users notice as a limitation.

**What's needed:** Give agents tools — starting with web search for Riley. The Anthropic SDK supports tool use natively. The architecture is ready: tool support would be contained to `src/lib/agent-execution/` (the only module that touches the SDK). Orchestrator and prompt assembler wouldn't change.

**Severity:** High — undermines the core value proposition until addressed
