# Trellis Backlog

Everything we've found that needs attention — bugs, missing features, and UX gaps. One list, easy to scan.

---

## Known Issues

Bugs and unexpected behavior found during testing.

### ~~1. Follow-ups don't route back to the previous agent~~ — FIXED in Phase 5

**Fixed:** 2026-03-30 (Phase 5). The orchestrator now tracks `last_agent_id` on the conversation record and passes it to the router. The router's system prompt includes follow-up handling instructions so short follow-ups ("make it shorter", "try again") route back to the agent that just responded.

---

## Feature Gaps

Capabilities that don't exist yet but will be needed.

### 1. Agents need tool use (web search, APIs)

**Found:** 2026-03-30 (Phase 4 testing)

**Why it matters:** The product promises "research → write → review" but Riley can only research from Claude's training data. Users asking about current events, trends, or real-time information (e.g., "what's the weather?") get a dead end. This will be the first thing users notice as a limitation.

**What's needed:** Give agents tools — starting with web search for Riley. The Anthropic SDK supports tool use natively. The architecture is ready: tool support would be contained to `src/lib/agent-execution/` (the only module that touches the SDK). Orchestrator and prompt assembler wouldn't change.

**Severity:** High — undermines the core value proposition until addressed

---

### ~~3. Conversation dropdown shows nothing on fresh accounts~~ — FIXED in Phase 5

**Fixed:** 2026-03-31 (Phase 5 bug fix round). The dropdown now always opens and shows "New Chat" at the top plus "No previous chats" when empty.

---

### 4. Conversation switcher dropdown UI could be more polished

**Found:** 2026-03-31 (Phase 5 testing by Kyle)

**What happened:** The dropdown layout works but feels rough. Kyle flagged it as "could be better."

**What should happen:** Revisit the dropdown design in a future polish pass — consider better spacing, transitions, or a small sidebar approach.

**Severity:** Low — functional, just not beautiful yet
