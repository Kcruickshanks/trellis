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

### 4. Orchestrator should be smarter about single-agent vs. multi-agent routing

**Found:** 2026-03-31 (Phase 6 design brainstorm)

**Why it matters:** The current orchestrator runs all 3 agents sequentially for every "team" intent. Research from Google DeepMind ([Towards a Science of Scaling Agent Systems](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/)) shows that multi-agent workflows only help when tasks are genuinely decomposable — and can hurt performance when they aren't. Some tasks that currently get the full research → write → review pipeline would produce better, faster output from a single capable agent.

**What's needed:** The orchestrator's routing logic should evaluate whether a task actually benefits from multi-agent collaboration vs. a single agent with a strong prompt. Factors: task complexity, decomposability, whether subtasks can parallelize, and whether coordination overhead outweighs the benefits.

**Severity:** Medium — the current approach works but adds unnecessary latency and cost for tasks that don't need it. Becomes more important as users create custom teams with more agents.

**When to address:** Post-Phase 6, before or alongside Phase 7. This is orchestrator-level work that benefits from having more agent variety (custom agents from Phase 6) to test against.

---

### 5. Conversation switcher dropdown UI could be more polished

**Found:** 2026-03-31 (Phase 5 testing by Kyle)

**What happened:** The dropdown layout works but feels rough. Kyle flagged it as "could be better."

**What should happen:** Revisit the dropdown design in a future polish pass — consider better spacing, transitions, or a small sidebar approach.

**Severity:** Low — functional, just not beautiful yet

---

### 6. Orchestrator doesn't differentiate agents with the same role

**Found:** 2026-04-01 (Phase 6 testing)

**Why it matters:** When a user creates a new agent via interview (e.g., "Dr. Riker", a Researcher specializing in colitis), the orchestrator routes research tasks to Riley (the original Researcher) instead of Dr. Riker. The router prompt at `src/lib/orchestrator/router.ts` lists agents by `id (name): role` but doesn't include domain or specialization info. When two agents share the same role, the LLM can't distinguish them and falls back to the first match.

**What's needed:** Include agent `domain` and `personalitySummary` in the router's agent descriptions so the LLM can match tasks to the most relevant specialist. May also need smarter fallback logic (match by domain keywords instead of just agent ID).

**Severity:** Medium-High — new agents created via interview are effectively invisible to the orchestrator until this is fixed
