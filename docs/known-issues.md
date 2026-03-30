# Known Issues

Bugs and UX gaps found during testing. Each entry includes what happened, what should have happened, and where the fix likely lives.

---

### 1. Follow-ups don't route back to the previous agent

**Found:** 2026-03-30 (Phase 4 testing)

**What happened:** User asked Casey to proofread text. Then said "make it shorter." Haiku classified the follow-up as "direct" and routed to Trellis, which compressed the explanation instead of shortening the corrected text.

**What should happen:** Follow-ups after an agent response should route back to that agent (or at least include context about what was just worked on). "Make it shorter" means "shorten the text you just worked on," not "give me a shorter explanation."

**Where to fix:** `src/lib/orchestrator/router.ts` — the router needs awareness of which agent last responded. May also need the orchestrator to pass "last agent" context to the router. Likely needs Phase 5 persistence to track conversation state properly.

**Severity:** Medium — affects conversational flow with agents
