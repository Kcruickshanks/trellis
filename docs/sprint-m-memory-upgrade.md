# Sprint M — Memory Upgrade (5-Piece Package)

## Context

**The problem.** Trellis's current memory system is the most primitive form of "memory": retrieve similar memories by embedding, inject them raw into the system prompt. It works, but it doesn't *feel* like learning. A user correcting Morgan three times ("less formal," "sound more human," "drop the jargon") gets three competing raw memories instead of one consolidated insight. Duplicates accumulate silently. The PCP is frozen at onboarding. The user can't see which agent learned what.

Three parallel research threads (agentic memory architectures, production implementations, and product UX) converged on the same finding: the leap from "retrieve + inject" to "feels like real learning" comes from **consolidation** (generalizing from scattered examples), **reconciliation** (new info updating old instead of stacking next to it), and **visible per-agent attribution** (the Trellis-specific superpower that single-assistant products like ChatGPT structurally can't do).

**The outcome.** A coordinated 5-piece memory upgrade that together pushes Trellis past ChatGPT/Claude/Gemini memory in a way none of them can match: a team of agents where **each agent has a notebook**, reflections produce **generalized rules from scattered examples**, duplicates **reconcile** instead of accumulate, the **PCP evolves** as the team lead learns about the user, and every memory event is **visible and attributable** in the workspace panel.

**Why now.** Phase 11 just shipped (routing simplification + skeleton-first workspace UX). The workspace panel architecture — composite `(runId, agentId)` tab keying, data-driven `TabBar`, clean SSE event flow — is the right foundation for a Memory tab. Waiting longer means the "raw injection" feel drifts further from the product promise ("your AI team remembers you and gets smarter").

## Decisions Locked

| Decision | Choice |
|---|---|
| Enricher model | Haiku (low-stakes pattern matching) |
| Reconciler model | **Sonnet** (high-stakes judgment) — env var `TRELLIS_MEMORY_RECONCILER_MODEL` |
| Consolidator model | **Sonnet** (generalization quality) — env var `TRELLIS_MEMORY_CONSOLIDATOR_MODEL` |
| DELETE action in reconciliation | **Disabled in v1** — env var `TRELLIS_MEMORY_ALLOW_DELETE` defaults false. Sonnet can propose DELETE but we convert to NOOP + audit until a week of audit logs confirms safety |
| Memory tab layout | **Split view** — top third live events, bottom two-thirds per-agent notebook with dropdown |
| PCP proposal governance | **Always require user approval** — every proposal from the team lead lands as `status: 'pending_review'` |
| Reflection trigger | **N-memories (10) per agent, fire-and-forget** + **cron backstop** every 6 hours |
| Per-memory attribution | **Per-memory `agentId`** in review tool schema (not global threading) — parallel dispatches need per-memory attribution |
| Cost governance | **Deferred to new Sprint M.5** (Cost Governance) immediately after Memory Sprint, before runtime/data upload. Memory Sprint adds cost telemetry hooks to give M.5 data |

## The 5 Pieces

1. **A-MEM write-time enrichment** — one Haiku call at save time generates `{ keywords, tags, contextDescription }` alongside the embedding. Feeds the 30% keyword component of RRF retrieval.
2. **Mem0 reconciliation on save** — before insert, fetch top-10 similar memories, Sonnet tool call returns `ADD/UPDATE/DELETE/NOOP`. Audit all decisions.
3. **Per-agent attribution** — per-memory `agentId` in the review tool schema. Parallel multi-agent dispatches correctly attribute memories to the specialist that learned them.
4. **Reflection / consolidation loops** — background Sonnet pass reads recent raw memories for an agent (minRawCount=10) and writes higher-level consolidated memories with `parent_memory_ids` provenance. Retrieval prefers consolidated over raw.
5. **PCP self-evolution via team lead tool calls** — team lead gets a new `propose_pcp_update` tool during review. Updates land as `status: 'pending_review'` for user confirmation in the Memory tab. Resolves Known Gap #3.
6. **(Bonus) Memory tab in workspace panel** — reusable `AgentNotebookView` + `MemoryEventList` components surface the five pieces visibly. Split-view layout. Designed project-scope-aware for Sprint 3 forward compatibility.

> **Edit-as-signal moved to Sprint BM-Core.** An earlier draft of this plan sketched a "Piece 7 — edit-as-signal" that would diff post-review specialist output against user-final edited output and extract lessons/PCP proposals. That work moves entirely to Sprint BM-Core. Rationale: its only consumer is the inline editor, which ships with BM-Core. Keeping them co-located is cleaner than splitting plumbing across two sprints. Sprint M remains tight; BM-Core owns the full edit-as-signal loop, calling Piece 5's `proposeUpdate` + `pending_review` flow to push edit-derived PCP updates. See `docs/roadmap-post-phase11.md`.

---

## Architecture Overview

### Layer boundaries (non-negotiable)

- `memory/` module cannot import `orchestrator/` or `agent-execution/`. The enricher, reconciler, and consolidator are **injected dependencies** instantiated in `src/lib/modules.ts` where agent-execution is already imported. The memory module defines the interfaces (`MemoryEnricher`, `MemoryReconciler`, `MemoryConsolidator`) but ships them as parameters.
- `context-profile/` module cannot import `orchestrator/`. PCP proposals flow through the orchestrator → context-profile, not the reverse.
- New components in `src/components/workspace/memory/` are reusable — they accept props, not store subscriptions (except `MemoryTabContent` which binds the store).

### Data model (new concepts)

- **Memory tiers**: `raw` (existing behavior — every save) vs `consolidated` (from reflection runs). Consolidated memories have `parent_memory_ids: uuid[]` for provenance.
- **Memory enrichment**: `keywords text[]`, `tags text[]`, `context_description text` on every memory. Searchable via an expanded `search_text` tsvector.
- **Reconciliation audit**: every save decision (ADD/UPDATE/DELETE/NOOP) logged to `memory_reconciliations` table for debugging + future "why does Casey know this?" UX.
- **PCP proposals**: `context_sections` gains `proposed_content`, `proposed_by_agent_id`, `proposed_reasoning`, `proposed_at`, `proposed_source_memory_id`, and `status` (`'active' | 'pending_review'`).
- **Cost telemetry hooks**: new `memory_operation_costs` jsonb field on `sessions` table accumulates per-operation costs (enricher, reconciler, consolidator) for Sprint M.5 budget work.

---

## Database Migrations

Four focused migrations. Run in order.

### `supabase/migrations/20260416_001_memory_amem_reflection.sql`

```sql
-- A-MEM enrichment + consolidation tier columns
ALTER TABLE memories
  ADD COLUMN keywords TEXT[],
  ADD COLUMN tags TEXT[],
  ADD COLUMN context_description TEXT,
  ADD COLUMN tier TEXT NOT NULL DEFAULT 'raw'
    CHECK (tier IN ('raw', 'consolidated')),
  ADD COLUMN parent_memory_ids UUID[],
  ADD COLUMN reflection_run_id UUID;

CREATE INDEX idx_memories_tier ON memories(user_id, tier);
CREATE INDEX idx_memories_parents ON memories USING GIN (parent_memory_ids)
  WHERE parent_memory_ids IS NOT NULL;
CREATE INDEX idx_memories_keywords ON memories USING GIN (keywords)
  WHERE keywords IS NOT NULL;
CREATE INDEX idx_memories_tags ON memories USING GIN (tags)
  WHERE tags IS NOT NULL;

-- Expand search_text tsvector to cover enrichment fields.
-- Cannot ALTER a GENERATED column; must drop + recreate atomically.
ALTER TABLE memories DROP COLUMN search_text;
ALTER TABLE memories ADD COLUMN search_text tsvector GENERATED ALWAYS AS (
  to_tsvector('english',
    coalesce(content, '') || ' ' ||
    coalesce(context_description, '') || ' ' ||
    coalesce(array_to_string(keywords, ' '), '') || ' ' ||
    coalesce(array_to_string(tags, ' '), ''))
) STORED;
CREATE INDEX idx_memories_search_text ON memories USING GIN (search_text);
```

### `supabase/migrations/20260416_002_memory_reconciliation_log.sql`

```sql
CREATE TABLE memory_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  decision TEXT NOT NULL CHECK (decision IN ('ADD','UPDATE','DELETE','NOOP')),
  target_memory_id UUID REFERENCES memories(id) ON DELETE SET NULL,
  resulting_memory_id UUID REFERENCES memories(id) ON DELETE SET NULL,
  candidate_content TEXT NOT NULL,
  reasoning TEXT,
  model TEXT,                       -- which model made the decision (e.g., "claude-sonnet-4-20250514")
  input_tokens INTEGER,             -- cost telemetry
  output_tokens INTEGER,            -- cost telemetry
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_memrec_user ON memory_reconciliations(user_id, created_at DESC);
CREATE INDEX idx_memrec_agent ON memory_reconciliations(agent_id, created_at DESC)
  WHERE agent_id IS NOT NULL;
```

### `supabase/migrations/20260416_003_pcp_proposals.sql`

```sql
ALTER TABLE context_sections
  ADD COLUMN proposed_content TEXT,
  ADD COLUMN proposed_by_agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  ADD COLUMN proposed_reasoning TEXT,
  ADD COLUMN proposed_at TIMESTAMPTZ,
  ADD COLUMN proposed_source_memory_id UUID REFERENCES memories(id) ON DELETE SET NULL,
  ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','pending_review'));

CREATE INDEX idx_context_pending ON context_sections(user_id)
  WHERE status = 'pending_review';
```

### `supabase/migrations/20260416_004_hybrid_memory_search_v3.sql`

Update `hybrid_memory_search` to:

1. Add optional `p_prefer_tier TEXT DEFAULT NULL` parameter. When `'consolidated'`, consolidated memories receive a `+0.4` RRF boost (larger than the `+0.3` project boost so consolidations reliably outrank their parent raws).
2. Exclude raw memories whose `id` appears in any consolidated memory's `parent_memory_ids` for the same user. CTE exclusion — the consolidation IS the current state. (Parent raws stay in DB for provenance, just don't surface in retrieval.)
3. Keep existing behavior for `p_user_id`, `p_query_embedding`, `p_query_text`, `p_limit`, `p_agent_id`, `p_types`, `p_project_id`.

### `supabase/migrations/20260416_005_session_memory_cost_telemetry.sql`

```sql
-- Cost telemetry hooks for Sprint M.5 (Cost Governance)
ALTER TABLE sessions
  ADD COLUMN memory_operation_costs JSONB NOT NULL DEFAULT '{}'::jsonb;
-- Shape: { enricher: { input_tokens, output_tokens, count },
--          reconciler: { ... }, consolidator: { ... } }

-- Atomic increment function (pattern copied from increment_precheck_counter)
CREATE OR REPLACE FUNCTION increment_memory_cost(
  p_session_id UUID,
  p_operation TEXT,  -- 'enricher' | 'reconciler' | 'consolidator'
  p_input_tokens INTEGER,
  p_output_tokens INTEGER
) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE sessions
  SET memory_operation_costs = jsonb_set(
    jsonb_set(
      jsonb_set(
        memory_operation_costs,
        ARRAY[p_operation, 'input_tokens'],
        to_jsonb(COALESCE((memory_operation_costs->p_operation->>'input_tokens')::int, 0) + p_input_tokens)
      ),
      ARRAY[p_operation, 'output_tokens'],
      to_jsonb(COALESCE((memory_operation_costs->p_operation->>'output_tokens')::int, 0) + p_output_tokens)
    ),
    ARRAY[p_operation, 'count'],
    to_jsonb(COALESCE((memory_operation_costs->p_operation->>'count')::int, 0) + 1)
  )
  WHERE id = p_session_id;
END;
$$;
```

Also update `src/lib/db/schema.sql` to reflect all five migrations (declarative reference, not executed).

---

## Module Changes By Piece

### Piece 1 — A-MEM Enrichment

**Files**:
- `src/lib/memory/types.ts` — add `MemoryEnricher` interface + `MemoryEnrichment` type, extend `Memory` and `NewMemory`
- `src/lib/memory/enricher.ts` — **new**, `createMemoryEnricher(agentExecution)` factory
- `src/lib/memory/index.ts` — `createMemoryModule` accepts optional `enricher`, `saveMemory` runs enricher + embedding in parallel via `Promise.allSettled`
- `src/lib/modules.ts` — instantiate enricher, pass into memory module
- `src/lib/memory/__tests__/enricher.test.ts` — **new**, 4 tests
- `src/lib/memory/__tests__/memory.test.ts` — extend with 3 enricher-related tests

**Enricher tool shape** (forced tool_use on Haiku):
```ts
{
  name: "submit_enrichment",
  input_schema: {
    type: "object",
    properties: {
      keywords: { type: "array", items: { type: "string" }, description: "3-8 searchable terms" },
      tags: { type: "array", items: { type: "string" }, description: "1-3 high-level categories" },
      contextDescription: { type: "string", description: "1-2 sentences: when would this matter?" }
    },
    required: ["keywords", "tags", "contextDescription"]
  }
}
```

**Critical**: `Promise.allSettled`, not `Promise.all` — enricher failure must never block memory save. On failure, save with empty arrays + null context description.

**Cost telemetry**: enricher calls `increment_memory_cost(sessionId, 'enricher', in, out)` after each call.

### Piece 2 — Mem0 Reconciliation

**Files**:
- `src/lib/memory/types.ts` — add `MemoryReconciler` interface, `ReconciliationDecision` type
- `src/lib/memory/reconciler.ts` — **new**, `createMemoryReconciler(agentExecution)` factory
- `src/lib/memory/index.ts` — add `reconcileAndSave(input, opts?)` method. Shortcut: zero similar results → direct `saveMemory` with no reconciler call. Otherwise invoke reconciler → switch on action → call `saveMemory` / `supersedeMemory` / `dismissMemory` / no-op. Always write audit row to `memory_reconciliations`.
- `src/lib/modules.ts` — instantiate reconciler, pass into memory module
- `src/lib/memory/__tests__/reconciler.test.ts` — **new**, 6 tests

**Reconciler tool shape** (forced tool_use on Sonnet):
```ts
{
  name: "reconcile_memory",
  input_schema: {
    type: "object",
    properties: {
      action: { enum: ["ADD", "UPDATE", "DELETE", "NOOP"] },
      targetMemoryId: { type: "string", description: "Required for UPDATE/DELETE" },
      mergedContent: { type: "string", description: "Required for UPDATE — new content after merging" },
      reasoning: { type: "string" }
    },
    required: ["action", "reasoning"]
  }
}
```

**DELETE guard** (env-var gated):
```ts
const allowDelete = process.env.TRELLIS_MEMORY_ALLOW_DELETE === "true";
if (decision.action === "DELETE" && !allowDelete) {
  // Convert to NOOP but preserve the reasoning in audit for safety review
  return { action: "NOOP", reasoning: `[DELETE_SUPPRESSED] ${decision.reasoning}` };
}
```

**Reuse existing code**: `supersedeMemory()` in `src/lib/memory/index.ts` already creates a new memory with `status='confirmed'` and marks the old one `superseded`. This is exactly what the UPDATE action needs. Carry forward enrichment from the old memory — only re-enrich if `mergedContent` differs materially.

**Cost telemetry**: reconciler writes `model`, `input_tokens`, `output_tokens` into each `memory_reconciliations` row AND calls `increment_memory_cost(sessionId, 'reconciler', in, out)`.

### Piece 3 — Per-Agent Attribution

**Critical correction from Plan phase**: the original "thread agentId through save" plan was wrong for parallel multi-agent dispatches. The review step sees BOTH specialists' outputs in one call and can produce memories from either. The fix is **per-memory `agentId`** in the tool schema.

**Files**:
- `src/lib/orchestrator/prompt-assembler.ts`:
  - Replace top-level `REVIEW_TOOL` const with `buildReviewTool(specialistOutputs)` function
  - Each memory item in the schema gains `agentId: { type: "string", enum: [...specialistIds, "team_lead"] }`
  - Update `parseReviewToolCall` to validate agentId against the allowed set; invalid → fall back to `specialistOutputs[0].agentId` with `console.warn` (don't drop the memory)
  - `ExtractedMemory` type gains `agentId: string`
- `src/lib/orchestrator/index.ts`:
  - `reviewAndSynthesize` builds the review tool per-call via `buildReviewTool(specialistOutputs)`
  - Save loop at ~line 626 passes `agentId: extracted.agentId === 'team_lead' ? teamLead?.id : extracted.agentId` and calls `memory.reconcileAndSave(...)` instead of `memory.saveMemory(...)`
  - Team lead review prompt gains a paragraph: "When extracting memories, attribute each one to the specific specialist it came from. Use `team_lead` only for cross-team observations."
- `src/lib/orchestrator/__tests__/prompt-assembler.test.ts` — extend with 3 tests for dynamic tool build + agentId validation
- `src/lib/orchestrator/__tests__/orchestrator.test.ts` — extend with 2 tests for parallel-dispatch attribution

### Piece 4 — Reflection / Consolidation Loops

**Files**:
- `src/lib/memory/types.ts` — add `MemoryConsolidator` interface, `ConsolidatedMemoryDraft` type
- `src/lib/memory/consolidator.ts` — **new**, `createMemoryConsolidator(agentExecution)` factory
- `src/lib/memory/index.ts` — add methods:
  - `getReflectionCandidates(userId, agentId, opts)` — DB query for `tier='raw' AND status='confirmed'`
  - `runReflection(userId, agentId, opts)` — orchestrates fetch → consolidate → save consolidated memories
  - `checkAndRunReflection(userId, agentId)` — cooldown + threshold check, fires `runReflection` if needed
- `src/app/api/cron/memory-reflection/route.ts` — **new**, protected by `CRON_SECRET` (same pattern as `api/cron/session-cleanup`)
- `vercel.json` — add cron schedule `{ path: "/api/cron/memory-reflection", schedule: "0 */6 * * *" }`
- `src/lib/modules.ts` — instantiate consolidator, pass into memory module
- `src/lib/memory/__tests__/consolidator.test.ts` — **new**, 4 tests
- `src/lib/memory/__tests__/reflection.test.ts` — **new**, 4 tests (runReflection, checkAndRunReflection, cron route)

**Consolidator tool shape** (forced tool_use on Sonnet):
```ts
{
  name: "submit_consolidations",
  input_schema: {
    type: "object",
    properties: {
      consolidations: {
        type: "array",
        items: {
          type: "object",
          properties: {
            content: { type: "string", description: "The generalized insight" },
            type: { enum: ["lesson", "knowledge", "habit", "decision"] },
            parentMemoryIds: { type: "array", items: { type: "string" } },
            keywords: { type: "array", items: { type: "string" } },
            tags: { type: "array", items: { type: "string" } },
            contextDescription: { type: "string" },
            reasoning: { type: "string", description: "Why these parents consolidate into this insight" }
          },
          required: ["content", "type", "parentMemoryIds", "keywords", "tags", "contextDescription", "reasoning"]
        }
      }
    },
    required: ["consolidations"]
  }
}
```

Consolidator pre-enriches its output so the saver doesn't re-run the enricher (saves one Haiku call per consolidated memory).

**Cooldown strategy**: `checkAndRunReflection` queries the most recent `tier='consolidated'` memory for `(userId, agentId)`. If `created_at > now() - 30 minutes`, skip. Else proceed.

**Defaults**: `minRawCount=10`, `maxRawCount=30`, `lookbackDays=30`.

**N-trigger integration**: at the end of `reviewAndSynthesize` memory save loop, for each unique `agentId` that received a new memory, call `void memory.checkAndRunReflection(userId, agentId)` fire-and-forget. Do NOT emit SSE events from the trigger — reflection runs after the response has been sent. Users see consolidated memories on next panel refresh via `/api/memories/events/recent`.

**Cron backstop**: `/api/cron/memory-reflection` iterates all users with ≥10 unconsolidated raws in the last 30 days, runs per-agent reflection, also runs user-wide cross-agent consolidation (`agentId=null`). Protected by `CRON_SECRET` bearer.

**Cost telemetry**: consolidator calls `increment_memory_cost(sessionId, 'consolidator', in, out)`. For cron runs, sessionId is null; write to a synthetic "system" session or skip telemetry (cron costs tracked in the Vercel billing dashboard anyway).

### Piece 5 — PCP Self-Evolution

**Files**:
- `src/lib/context-profile/types.ts` — extend `ContextSection` with proposal fields, add `UpdateSource` value `'memory'` (already exists per CLAUDE.md)
- `src/lib/context-profile/index.ts`:
  - **Modify `proposeUpdate`**: when `source === 'memory'` or `source === 'system'` with an `agentId`, write to `proposed_*` columns with `status='pending_review'`. Return `{ accepted: false, status: 'pending_review' }`. Content unchanged. When `source === 'user'` or `source === 'onboarding'`, preserve the old auto-apply behavior.
  - Add `acceptProposal(userId, key)` — move `proposed_content` → `content`, bump `version`, set `last_source='user'`, clear proposed_* fields, set `status='active'`
  - Add `rejectProposal(userId, key)` — clear proposed_* fields, set `status='active'`
  - Add `listPendingProposals(userId)` — return sections where `status='pending_review'`
- `src/lib/orchestrator/prompt-assembler.ts`:
  - Add `PCP_PROPOSAL_TOOL` definition
  - `assembleReviewHandoff` returns `tools: Tool[]` (plural), including both `submit_review` and `propose_pcp_update`
  - Tool choice relaxes from forced `submit_review` to `{ type: "auto" }` — the team lead can call one or both
- `src/lib/orchestrator/index.ts`:
  - `reviewAndSynthesize` handles dual tool calls — parses `submit_review` (always) + `propose_pcp_update` (optional) from the same assistant turn
  - **Fallback**: if tool_calls is empty (neither tool was invoked), default to `verdict: 'approve'` with no memories and no proposals. Log a warning counter.
  - For each PCP proposal, call `contextProfile.proposeUpdate(userId, key, content, 'memory', { agentId: teamLeadId, reasoning, sourceMemoryId })`
  - Emit `pcp_proposal` SSE event (see Orchestrator section)
- `src/app/api/profile/proposals/route.ts` — **new**
  - `GET` → `listPendingProposals(userId)`
  - `POST { sectionKey, action: 'accept' | 'reject' }` → `acceptProposal` or `rejectProposal`
  - Uses `getAuthenticatedUser` + Zod, same pattern as `/api/memories/route.ts`
- `src/lib/context-profile/__tests__/context-profile.test.ts` — extend with 6 tests for proposal workflow

### Piece 6 — Memory Tab in Workspace Panel

**New components** (all in `src/components/workspace/memory/` except `MemoryTabContent`):
- `src/components/workspace/MemoryTabContent.tsx` — tab root, binds panel store, renders split view
- `src/components/workspace/memory/MemoryEventList.tsx` — **reusable**, props: `{ events: MemoryEvent[] }`. Top-of-panel live feed.
- `src/components/workspace/memory/AgentNotebookView.tsx` — **reusable**, props: `{ agentId, projectId?, userId }`. Internally fetches `/api/memories/notebook?agentId=...&projectId=...`. This is the component Sprint 3 drops on the project homepage with zero rework.
- `src/components/workspace/memory/MemoryEventItem.tsx` — single row ("Casey learned X", "Morgan applied Casey's lesson", etc.). Archetype color + icon per event kind.
- `src/components/workspace/memory/PcpProposalCard.tsx` — Accept/Reject card for pending PCP proposals. Renders the proposed diff (old content → new content).

**Panel store additions** (`src/stores/panel-store.ts`):
- Extend `PanelTab` to `"tasks" | "documents" | "specialist" | "memory"`
- Add `MemoryEvent` type (see Orchestrator section below for fields)
- Add state: `memoryEventsByProject: Record<string, MemoryEvent[]>` — **project-scoped from day one** to avoid Sprint 3 migration. Cap each project's array at 200 entries, drop oldest.
- Add state: `memoryTabUnreadCount: number`
- Add actions: `appendMemoryEvent(event)`, `clearMemoryEvents(projectId)`, `markMemoryTabRead()`
- **Not persisted** via `partialize` — memoryEventsByProject rebuilds from `/api/memories/events/recent` on panel open

**TabBar.tsx change**: add Memory tab as always-visible when panel is open (not gated on events being present). Position: rightmost tab. Icon: minimal book/brain SVG using `--color-primary`. Unread count badge when `memoryTabUnreadCount > 0`.

**WorkspacePanel.tsx change**: extend the render switch with `panelTab === "memory" ? <MemoryTabContent /> : ...`.

**Split view layout in `MemoryTabContent`**:
```
┌─ Memory tab ──────────────┐
│ Live events (scroll)      │  ← <MemoryEventList events={eventsForCurrentProject} />
│ Height: ~33%              │
├───────────────────────────┤
│ Notebook: [Agent ▼]       │  ← <AgentNotebookView agentId={...} projectId={activeProjectId} userId={...} />
│ Height: ~67%              │
│                           │
│ Consolidated (section)    │
│ Raw (section)             │
└───────────────────────────┘
```

Default agent selection: the most recent agent to emit a `learned` event for this project. Falls back to the first team agent.

**Performance**: use Zustand `shallow` equality selectors in all memory components to avoid re-render storms. Events can arrive rapidly during dispatches.

**ChatPanel SSE handler additions** (`src/components/chat/ChatPanel.tsx`):
- `memory_learned` → `appendMemoryEvent({ kind: 'learned', ... })`
- `memory_applied` → `appendMemoryEvent({ kind: 'applied', ... })`
- `memory_reconciled` → `appendMemoryEvent({ kind: 'reconciled', ... })`
- `memory_consolidated` → `appendMemoryEvent({ kind: 'consolidated', ... })`
- `pcp_proposal` → `appendMemoryEvent({ kind: 'pcp_proposed', ... })`

**Existing `memory_saved` and `memory_suggestion` handlers stay unchanged** — they drive the inline chat badge. Dual-emission (chat + panel) is intentional and near-free.

**Panel auto-open behavior**: do NOT auto-open the panel on memory events. Just increment `memoryTabUnreadCount`. If the panel is already open but on a different tab, show the unread badge on the Memory tab.

---

## Orchestrator Changes

### New SSE event types (`src/lib/orchestrator/types.ts`)

Add to `OrchestratorEvent` union:

```ts
| {
    type: "memory_learned";
    runId?: string;
    agentId: string;
    agentName: string;
    memoryId: string;
    memoryType: MemoryType;
    content: string;
    confidence: MemoryConfidence;
  }
| {
    type: "memory_applied";
    runId?: string;
    agentId: string;        // the specialist that retrieved + used this memory
    agentName: string;
    memoryId: string;
    memoryType: MemoryType;
    content: string;
    sourceAgentId?: string; // which specialist originally learned it (for "Morgan applied Casey's lesson")
  }
| {
    type: "memory_reconciled";
    runId?: string;
    agentId: string;
    action: "ADD" | "UPDATE" | "DELETE" | "NOOP";
    memoryId: string | null;
    reasoning: string;
  }
| {
    type: "memory_consolidated";
    agentId: string | null;
    consolidatedMemoryId: string;
    parentMemoryIds: string[];
    content: string;
  }
| {
    type: "pcp_proposal";
    runId?: string;
    proposedBy: string;
    sectionKey: SectionKey;
    proposedContent: string;
    reasoning: string;
    sourceMemoryId?: string;
  }
```

`memory_saved` and `memory_suggestion` stay in the union for ChatPanel badge compatibility.

### `memory_applied` event emission

The closure `getAgentMemoryBlock` currently returns just a `block: string`. Change it to return `{ block: string; applied: AppliedMemory[] }` where `applied` is the top-3 scored memories actually used. Then the caller (in `handleDirect`, `handleSingleAgent`, `handleTeam`) emits `memory_applied` events per retrieved memory immediately after the agent starts, before the agent's first text chunk.

**Gotcha**: `getAgentMemoryBlock` is a closure captured inside dispatch handlers. Events must be emitted from the generator context, not the closure. Structural change: refactor the closure to return applied memories; the caller yields events. Affects `handleDirect`, `handleSingleAgent` (both sequential + parallel paths), `handleTeam`.

### Reflection trigger

After `reviewAndSynthesize`'s memory save loop completes, for each unique `agentId` that received a new memory:
```ts
void memoryModule.checkAndRunReflection(userId, agentId).catch(err =>
  console.warn("[orchestrator] reflection check failed:", err?.message ?? err)
);
```
Fire-and-forget. Does NOT block the SSE stream. Does NOT emit events (runs async after response completes).

---

## API Routes

All new routes follow `getAuthenticatedUser` + Zod validation pattern from existing `src/app/api/memories/route.ts`.

**New**:
- `GET /api/memories/notebook?agentId=<uuid>&projectId=<uuid>&limit=50` — returns consolidated + recent raw memories for an agent, project-filtered. Feeds `AgentNotebookView`. Response shape: `{ consolidated: Memory[]; raw: Memory[] }`.
- `GET /api/memories/events/recent?since=<iso>&projectId=<uuid>` — returns a union of recent memory saves, reconciliations, and consolidated memories as `MemoryEvent[]`. Feeds `MemoryEventList` on panel open. Deduplicates against client-held events via timestamps.
- `GET /api/profile/proposals` — returns `listPendingProposals(userId)`.
- `POST /api/profile/proposals` — body `{ sectionKey, action: 'accept' | 'reject' }` → `acceptProposal` or `rejectProposal`.
- `GET /api/cron/memory-reflection` — cron endpoint protected by `CRON_SECRET`. Iterates users with ≥10 unconsolidated raws, runs reflection per-(user, agent).

**Reuse**:
- `src/lib/supabase/get-user.ts` for auth
- `src/app/api/cron/session-cleanup/route.ts` as the cron pattern reference

---

## Cost Telemetry Hooks (Prep for Sprint M.5)

Memory Sprint adds cost telemetry infrastructure so Sprint M.5 (Cost Governance) can immediately consume it without changing the memory module.

**What's tracked**:
- Every enricher, reconciler, consolidator call records `input_tokens`, `output_tokens`, `model`, and increments the corresponding counter in `sessions.memory_operation_costs`
- `memory_reconciliations` rows capture per-decision cost (for reconciliation audit trail)
- New env vars: `TRELLIS_MEMORY_RECONCILER_MODEL`, `TRELLIS_MEMORY_CONSOLIDATOR_MODEL` (default `claude-sonnet-4-20250514`), `TRELLIS_MEMORY_ENRICHER_MODEL` (default `claude-haiku-4-5-20251001`), `TRELLIS_MEMORY_ALLOW_DELETE` (default `false`)

**What Sprint M.5 consumes**:
- Per-session memory cost → roll up to per-user-per-day dashboards
- Reconciliation model distribution → validate Sonnet vs Haiku cost/quality trade-off
- Reflection frequency → tune `minRawCount` threshold

No dedicated cost dashboard in this sprint — that's M.5's job. Telemetry writes to existing DB columns; no new infrastructure.

---

## Implementation Order

**Day 1-2: Migrations + type expansion**
- Write all 5 migrations (memory columns, reconciliation log, PCP proposals, hybrid_search v3, session cost telemetry)
- Run migrations against dev Supabase
- Extend `src/lib/memory/types.ts` and `src/lib/context-profile/types.ts` with new types
- Update `rowToMemory` / `rowToContextSection` mappers
- Expand `src/lib/db/schema.sql` reference
- **Checkpoint**: `npm test` passes with expanded types

**Day 3: Piece 1 — A-MEM Enrichment**
- `src/lib/memory/enricher.ts` + tests
- `src/lib/modules.ts` wiring
- `saveMemory` integration with `Promise.allSettled`
- Cost telemetry `increment_memory_cost('enricher', ...)`
- **Checkpoint**: new memories save with keywords/tags/context_description in dev; verify in DB

**Day 4-5: Piece 2 — Mem0 Reconciliation**
- `src/lib/memory/reconciler.ts` + tests
- `reconcileAndSave` method in memory module
- Audit log writes
- DELETE guard (env-var gated, default false)
- Cost telemetry
- **Checkpoint**: in dev, trigger a contradiction (save "prefer A", then save "actually prefer B") and verify UPDATE action fires, old memory marked superseded, audit row written. Test DELETE guard converts to NOOP.

**Day 6: Piece 3 — Per-Agent Attribution**
- Dynamic `buildReviewTool(specialistOutputs)` function
- `parseReviewToolCall` agentId validation + fallback
- Orchestrator save loop uses `reconcileAndSave` with `agentId`
- Team lead review prompt update
- `memory_learned` SSE event emission
- **Checkpoint**: parallel dispatch with Casey + Morgan produces correctly-attributed memories

**Day 7-8: Piece 4 — Reflection / Consolidation**
- `src/lib/memory/consolidator.ts` + tests
- `runReflection`, `getReflectionCandidates`, `checkAndRunReflection` methods
- SQL function v3 (tier-aware retrieval)
- N-trigger fire-and-forget integration in `reviewAndSynthesize`
- `/api/cron/memory-reflection/route.ts`
- `vercel.json` cron schedule
- **Checkpoint**: seed dev DB with 15 raw memories for one agent, fire reflection, verify consolidated memory appears with correct `parent_memory_ids`; retrieval prefers it

**Day 9: Piece 5 — PCP Self-Evolution**
- Extend `context-profile/index.ts` with proposal methods
- `PCP_PROPOSAL_TOOL` definition
- Dual-tool parsing in `reviewAndSynthesize` (`toolChoice: auto`)
- `/api/profile/proposals/route.ts`
- `pcp_proposal` SSE event emission
- **Checkpoint**: proposal appears in `/api/profile/proposals` GET; accept via POST updates section `content` and `version`

**Day 10-11: Piece 6 — Memory Tab UX**
- Panel store additions (`memoryEventsByProject`, actions, `MemoryEvent` type)
- `MemoryTabContent.tsx` + subcomponents
- `TabBar.tsx` extension
- `WorkspacePanel.tsx` render branch
- `ChatPanel.tsx` new SSE handlers
- `/api/memories/notebook/route.ts`
- `/api/memories/events/recent/route.ts`
- **Checkpoint**: end-to-end browser test — chat → see "Casey learned X" in Memory tab → switch to notebook → see memory with enrichment + provenance → accept PCP proposal → section updated

**Day 12-13: Polish, verify, commit**
- Manual browser verification (see plan below)
- Greenhouse Minimal pass — verify animations, colors, typography
- Opt-in integration tests against real Haiku/Sonnet (env-gated)
- Single squash commit to worktree

---

## Verification Plan

### Unit tests to create / extend (~30 new tests)

- `src/lib/memory/__tests__/enricher.test.ts` — 4 tests (happy path, failure fallback, tool_use parsing, cost telemetry call)
- `src/lib/memory/__tests__/reconciler.test.ts` — 6 tests (ADD shortcut, ADD full path, UPDATE, DELETE-suppressed, DELETE-enabled via env, NOOP, audit row)
- `src/lib/memory/__tests__/consolidator.test.ts` — 4 tests (consolidation happy path, parent_memory_ids correctness, enrichment passthrough, failure fallback)
- `src/lib/memory/__tests__/reflection.test.ts` — 4 tests (runReflection threshold, cooldown skip, cron route CRON_SECRET, continues on per-user failure)
- `src/lib/memory/__tests__/memory.test.ts` — 3 enricher integration tests
- `src/lib/orchestrator/__tests__/prompt-assembler.test.ts` — 3 dynamic tool build + agentId validation tests + 2 PCP proposal tool tests
- `src/lib/orchestrator/__tests__/orchestrator.test.ts` — 2 parallel-dispatch attribution tests + 2 memory_learned emission tests
- `src/lib/context-profile/__tests__/context-profile.test.ts` — 6 tests (propose pending, propose user auto-apply, acceptProposal, rejectProposal, listPendingProposals, proposer tracking)

### Integration tests (~3, env-gated behind `TRELLIS_INTEGRATION=true`)

- End-to-end: dispatch → review → reconcile → save → `memory_learned` event (uses real Sonnet reconciler)
- Reflection run on a seeded user with 15 raw memories (real Sonnet consolidator)
- PCP proposal round-trip: propose → pending → accept → updated section

### Manual browser verification checklist

1. New chat in the General project. Ask a research question. Verify Casey streams output, review fires, memory badge in chat, Memory tab pill count ticks to 1.
2. Open Memory tab. Verify split view: live events top, notebook bottom. Casey's memory appears in the event list AND in her notebook.
3. Send a follow-up that triggers Morgan with a retrieval relevant to Casey's memory. Verify `memory_applied` event renders as "Morgan applied Casey's lesson".
4. Say a contradictory preference ("actually I don't like X"). Verify `reconcileAndSave` fires UPDATE action, old memory marked superseded, new memory visible in notebook, audit log in DB.
5. Force DELETE path: set `TRELLIS_MEMORY_ALLOW_DELETE=true`, contradict harder. Verify DELETE fires once. Flip env var back to false, verify NOOP suppression works with `[DELETE_SUPPRESSED]` prefix in audit reasoning.
6. Seed 15 raw memories for Casey quickly (via direct `saveMemory` calls in a test script). Wait for N-trigger. Verify `tier='consolidated'` row appears with correct `parent_memory_ids` and retrieval starts preferring it.
7. Trigger a PCP proposal (say "moving forward I prefer casual tone in everything"). Verify `pcp_proposal` event renders `PcpProposalCard` with accept/reject buttons. Accept. Verify `context_sections` updates, version bumps, `last_source='user'`.
8. Refresh page. Verify memory tab rehydrates from `/api/memories/events/recent` with recent events. Notebook re-fetches per-agent memories. State is NOT persisted in localStorage.
9. Verify cost telemetry: check `sessions.memory_operation_costs` is populated for enricher + reconciler operations. Check `memory_reconciliations` has `model`, `input_tokens`, `output_tokens`.

### Metrics to check in dev

- Memory count growth rate (should stabilize after reconciliation lands)
- Reconciliation action distribution (ADD should dominate; UPDATE > 5% indicates dedup is active)
- Consolidated-to-raw ratio per agent
- PCP proposal accept rate (target >60%)
- Per-dispatch memory cost (verify it matches predicted ~$0.019 on Sonnet path)

---

## Critical Files Reference

These five files hold the load-bearing changes — everything else is supporting infrastructure:

- `C:\Users\Kyle\.claude\projects\trellis\src\lib\memory\index.ts` — new methods (`reconcileAndSave`, `runReflection`, `checkAndRunReflection`, `getReflectionCandidates`), enricher/reconciler/consolidator injection
- `C:\Users\Kyle\.claude\projects\trellis\src\lib\orchestrator\index.ts` — per-agent attribution threading, `memory_applied` emission, reflection N-trigger, dual tool-call parsing for PCP proposals
- `C:\Users\Kyle\.claude\projects\trellis\src\lib\orchestrator\prompt-assembler.ts` — `buildReviewTool(specialistOutputs)` dynamic schema, `PCP_PROPOSAL_TOOL`, updated `assembleReviewHandoff` with dual tools
- `C:\Users\Kyle\.claude\projects\trellis\src\lib\context-profile\index.ts` — `proposeUpdate` pending-state logic, `acceptProposal`, `rejectProposal`, `listPendingProposals`
- `C:\Users\Kyle\.claude\projects\trellis\src\stores\panel-store.ts` — `memoryEventsByProject`, `memoryTabUnreadCount`, memory tab actions

## Full File List (created / modified)

### Created
- `supabase/migrations/20260416_001_memory_amem_reflection.sql`
- `supabase/migrations/20260416_002_memory_reconciliation_log.sql`
- `supabase/migrations/20260416_003_pcp_proposals.sql`
- `supabase/migrations/20260416_004_hybrid_memory_search_v3.sql`
- `supabase/migrations/20260416_005_session_memory_cost_telemetry.sql`
- `src/lib/memory/enricher.ts`
- `src/lib/memory/reconciler.ts`
- `src/lib/memory/consolidator.ts`
- `src/lib/memory/__tests__/enricher.test.ts`
- `src/lib/memory/__tests__/reconciler.test.ts`
- `src/lib/memory/__tests__/consolidator.test.ts`
- `src/lib/memory/__tests__/reflection.test.ts`
- `src/app/api/memories/notebook/route.ts`
- `src/app/api/memories/events/recent/route.ts`
- `src/app/api/profile/proposals/route.ts`
- `src/app/api/cron/memory-reflection/route.ts`
- `src/components/workspace/MemoryTabContent.tsx`
- `src/components/workspace/memory/MemoryEventList.tsx`
- `src/components/workspace/memory/AgentNotebookView.tsx`
- `src/components/workspace/memory/MemoryEventItem.tsx`
- `src/components/workspace/memory/PcpProposalCard.tsx`

### Modified
- `src/lib/memory/types.ts`
- `src/lib/memory/index.ts`
- `src/lib/memory/__tests__/memory.test.ts`
- `src/lib/context-profile/types.ts`
- `src/lib/context-profile/index.ts`
- `src/lib/context-profile/__tests__/context-profile.test.ts`
- `src/lib/orchestrator/types.ts`
- `src/lib/orchestrator/index.ts`
- `src/lib/orchestrator/prompt-assembler.ts`
- `src/lib/orchestrator/__tests__/prompt-assembler.test.ts`
- `src/lib/orchestrator/__tests__/orchestrator.test.ts`
- `src/lib/modules.ts`
- `src/lib/db/schema.sql`
- `src/stores/panel-store.ts`
- `src/components/workspace/WorkspacePanel.tsx`
- `src/components/workspace/TabBar.tsx`
- `src/components/chat/ChatPanel.tsx`
- `vercel.json`

---

## Sprint 3 + Sprint BM-Core Forward Compatibility Notes

Sprint 3 (project-as-homepage reframe) will move the workspace panel from chat-scoped to project-scoped and add a project homepage surface. Sprint BM-Core (Brainstorm Mode MVP) will add inline editing + edit-as-signal extraction on top of the post-Sprint-7 workspace panel. Sprint M is designed to minimize rework for both:

- **`AgentNotebookView` accepts `{ agentId, projectId?, userId }` props from day one.** Sprint 3 embeds it on the project homepage with `<AgentNotebookView projectId={currentProjectId} ... />`. Zero component changes.
- **`MemoryEventList` takes `{ events }` as pure props.** Sprint 3 can instantiate it with a different data source (e.g., a project-scoped aggregate) without store coupling.
- **`memoryEventsByProject` is keyed by project from day one.** Sprint 3 doesn't need a migration; the project homepage reads the same slice.
- **`/api/memories/notebook` and `/api/memories/events/recent` accept `projectId` query params.** Sprint 3 can reuse them unchanged.
- **Memory tab stays in the chat workspace panel** after Sprint 3 — it's the live-events view during conversation. The project homepage gets a persistent notebook view rendering the same components.

**One caveat**: if Sprint 3 significantly changes the workspace panel's header pattern (e.g., project name replaced with project breadcrumbs + tabs), `MemoryTabContent`'s split-view proportions may need tuning. Low risk, isolated component.

**BM-Core compatibility**: Piece 5's `proposeUpdate(userId, key, content, source, { agentId, reasoning, sourceMemoryId })` gains a secondary consumer. Beyond team-lead-initiated proposals during review (Piece 5's original use case), BM-Core's edit-as-signal extraction calls the same method with `source='memory'` and `agentId=teamLeadId` to push edit-derived PCP updates through the `pending_review` flow. Schema and semantics are unchanged — BM-Core wires a new input source to existing plumbing. Future sessions should NOT treat Piece 5 as review-only.

---

## Risks and Mitigations

1. **Review tool `toolChoice: auto` could emit neither tool**. Mitigation: fallback to `verdict: approve, memories: []` when tool_calls is empty. Add warning counter log.
2. **Reconciliation DELETE mistakes**. Mitigation: disabled by default in v1, convert to NOOP with `[DELETE_SUPPRESSED]` prefix in audit reasoning. Enable via `TRELLIS_MEMORY_ALLOW_DELETE=true` after a week of audit data.
3. **Enricher failures poisoning saveMemory**. Mitigation: `Promise.allSettled`, empty enrichment on failure, unit-tested.
4. **Cost creep**. Mitigation: Sonnet memory ops add ~$12/heavy-user/month (~16% overhead). Env vars allow swap to Haiku. Sprint M.5 (Cost Governance) scheduled next to build workflow limits before runtime sprint.
5. **Parallel dispatch misattribution**. Mitigation: per-memory `agentId` in review tool schema (not global threading). Validated against allowed enum.
6. **Memory tab re-render storms**. Mitigation: Zustand `shallow` selectors in all memory components, bounded event array (200 cap per project).
7. **PCP proposal TOCTOU**. Mitigation: latest proposal overwrites previous pending. Acceptable for v1 — users see the latest.
8. **Reflection cron failure for one user blocks others**. Mitigation: per-user try/catch in the cron iterator. Log + continue pattern.

---

## What Ships After Sprint M

**Sprint M.5 — Cost Governance** (new slot, added mid-discussion). Consumes the cost telemetry hooks from Sprint M:
- Per-user-per-day cost rollup from `sessions.memory_operation_costs` + existing `sessions.token_usage`
- Workflow/dispatch limits per pricing tier (Free / Pro / Team)
- Pre-dispatch budget checks with friendly warning UX
- Monthly cost dashboard (Kyle-facing, not user-facing yet)
- Target: ~1 sprint. Lands before Sprint 5 (Runtime + Data Upload) where per-user cost starts mattering more.

Updated post-Sprint-M sequence:
1. ✅ Phase 11 (shipped)
2. Sprint 1: HITL foundation (approve-between-specialists)
3. Sprint 2: Mid-stream interrupt
4. **Sprint M: Memory upgrade** (this plan)
5. **Sprint M.5: Cost governance** (consumes Sprint M telemetry)
6. Sprint 3: Project-as-homepage reframe
7. Sprint 4: Tool registry refactor
8. Sprint 5: Runtime + data upload + artifacts
9. Sprint 6: Google Drive integration (read-only)
10. Sprint 7: Write scopes + more integrations
