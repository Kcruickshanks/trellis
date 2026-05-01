# Handoff — Second Prompt Audit (pre-merge of Chunk 06)

**Written:** 2026-04-24 (after Chunk 06 code commits, before merge)
**Audience:** Fresh Claude session picking up the prompt-audit task.
**You have CLAUDE.md loaded.** Read it first if you haven't. This doc fills in the "what to do next + how we work here" context.

---

## 1. Where we are right now

### The 6-chunk fix sprint is 11/11 commits shipped on a branch — NOT merged

PR #16 — `fix-sprint chunk 06: hygiene cleanup` — is OPEN on GitHub:
- **Branch:** `fix-sprint/06-hygiene-cleanup`
- **PR:** https://github.com/Kcruickshanks/trellis/pull/16
- **Commits:** 11 (see `plans/fix-sprint-from-audit/06-hygiene-cleanup/status.md` for the full list)
- **State:** preview-pending, NOT merged. Kyle paused preview-verify to run this audit first.

| Chunk | Status |
|---|---|
| 01 P1 beta blockers | shipped on main (b33acda) |
| 02 WF-F1 atomic RPC + realtime hotfix | shipped on main (99b519f + 4547174) |
| 03 prompt-architecture patterns | shipped on main (PR #11) |
| 04 code reliability | shipped on main (c3c8df7) |
| 05 runtime polish + refresh-only bug sweep | shipped on main (785eb29) |
| 06 hygiene cleanup | branch exists, PR #16 OPEN, unmerged |

### What's specifically pending on the branch

1. **11 commits of Chunk 06 work.** `git log main..fix-sprint/06-hygiene-cleanup --oneline` shows them.
2. **One minor wording cleanup Kyle flagged but didn't greenlight yet** — the word "budget" in the RES-F1 Stop Conditions rule at `archetypes.ts` should become "remaining tool-call allowance" to avoid colliding with Sprint M.5's not-yet-built cost-governance "budget" language. Trivial one-commit fix, held because Kyle wanted this audit FIRST.

### Why the audit runs before merge

Chunk 06 shipped ~15 prompt edits across 5 files (archetypes.ts, prompt-assembler.ts, content-team.ts, interview-prompt.ts, interview-modules.ts). Kyle wants a second pass to verify the WHOLE prompt surface (not just the edits) is robust AND concise — before those edits ship to users. If the audit surfaces new findings, they likely land on the same branch or a follow-up chunk bundled with Chunk 06.

---

## 2. How we work here

### Rules that WILL break things if you ignore them

1. **CLAUDE.md's Live Invariants ARE the contract.** Skim the whole file before touching anything. Pay special attention to the Prompts section — every ⭐-marked entry is a rule the audit must not weaken or contradict.

2. **Audit-only first, fixes second.** This task is AUDIT. No code edits during the audit phase — write findings to a doc. Fixes come as a follow-up chunk (if they land on `fix-sprint/06-hygiene-cleanup`) or a new branch (if scope grows). Same pattern as the original `plans/modular-audit-findings.md` → 6 fix chunks.

3. **No bandaids — root cause.** Per Kyle's memory `feedback_no_bandaids_root_cause.md`: "guards/filters/retries that mask problems are unacceptable ('AI slop'); fix at architectural root with proof-of-bug scenario first." For prompts this means: if a rule is unreliable, trace WHY (redundancy, contradiction, signal-dilution, wrong layer) before proposing a tweak. Don't bolt on another CRITICAL marker to "make it stick."

4. **Broaden fixes.** Per `feedback_broaden_fixes.md`: when a finding fires in one archetype/prompt, sweep siblings for the same pattern before writing it up. The audit should explicitly enumerate sibling sites checked.

5. **No new ⭐ invariants without Kyle's approval.** Audit can recommend invariants; Kyle decides.

### Working with Kyle

From `CLAUDE.md` + memory files:
- Kyle is **not a developer** — 12+ years in BI, strong product instincts, doesn't write code. **Explain key findings in detail** when trade-offs matter.
- **Plain language over jargon.** Architectural analogies beat code walks.
- **Don't ask Kyle to debug.** Diagnose, fix, surface the finding + proposed fix.
- **DO ask Kyle about product decisions** — UX implications, which tradeoffs to pick, scope-and-stop.
- **Deep-dive core features** (per `feedback_deep_dive_core_features.md`): for architecturally load-bearing work, do multiple validation loops + challenge first-pass deferrals + include "what this unlocks for future sprints."
- **Timeline isn't the scope constraint** (per `feedback_timeline_not_a_constraint.md`): Claude Code builds it; multi-week estimates don't justify trimming scope.

### Testing conventions

- **Vitest for all tests.** This audit is content-only (prompt text) so will add few or no new tests. Existing test pins on specific prompt strings should stay green — if a proposed rewrite breaks a pin, either (a) update the pin to reflect the new contract, or (b) reshape the rewrite to preserve the substring. Pins on phrases like `"only propose memories that are NEW"`, `"RESEARCH QUALITY CHECK"`, `"## About This User"`, `"## What You Remember"` are load-bearing.
- Existing prompt-assembler tests (`src/lib/orchestrator/__tests__/prompt-assembler.test.ts` — 136 tests) are the regression backstop for structure/presence of headers and blocks.

---

## 3. Your job: Prompt audit for robustness + conciseness

### The tension Kyle wants resolved

> "Make sure prompts are robust and we catch a lot of the things we are trying to control for (no degradation) but also concise and to the point so the LLM does not hallucinate. … This tool is interview-driven and the archetypes are meant to be strong on their own, but when combined with prompt injection from various sources (PCP/Memory/Project context/etc) they get even better."

Decoded, the audit has **two dimensions**:

**Robustness.** For each degradation class Trellis is trying to prevent, is there clear, load-bearing guidance in the prompts that reliably fires? Or are there gaps, weak triggers, or rules buried under other rules?

**Conciseness.** For each prompt surface, is the signal-to-noise ratio high? Or are CRITICAL markers inflated, rules duplicated across layers, headers nested too deep, or verbose phrasings making the LLM spend attention on framing rather than task?

The interview-driven + injection-layered architecture means **prompts compose at runtime**: archetype protocol + interview-generated systemPrompt + PCP + memory + workspace context + voice block + handoff envelope. Each layer contributes; the COMBINED prompt is what the model sees. The audit must evaluate both individual layers AND their composed behavior.

### Degradation classes to audit for coverage

For each class below, the audit must answer: (1) which prompt layer owns the rule, (2) is the rule clear/concise/unambiguous, (3) does it fire reliably under realistic user inputs, (4) does any other layer contradict or dilute it.

| # | Class | Owner layer(s) today |
|---|---|---|
| C1 | Silent substitution of user-named specifics | SPECIALIST_GUARDRAIL bullet 1 |
| C2 | Stale claims on time-varying subjects (Class A/B) | Researcher Freshness / Writer Fact-Check / Analyst Source of Data / Strategist Verify Market Claims / Engineer Version Awareness / Reviewer Spot-Check |
| C3 | Factual accuracy in deliverables | same as C2 |
| C4 | User framing preservation (temporal qualifiers, mirror-framing) | `assembleTeamLeadDecision` CRITICAL rule |
| C5 | Internal-system identifier leakage (vendor names, module paths, file paths) | `sanitizeFailureReason` + per-prompt conventions |
| C6 | Tool selection discipline (which tool for which job) | Researcher Tool Use, Engineer Version Awareness |
| C7 | Methodology exposure / BLUF ordering | Analyst Methodology-Visible-Conclusion-First, Strategist Lead-With-Recommendation |
| C8 | User-stated constraints as PRIMARY | Analyst Source of Data, Strategist Source of Constraints, Engineer Source of Spec, Writer Match the Format (brief-precedence — Chunk 06 WRI-F3) |
| C9 | Team-lead-as-presenter (deliverable-shape not conversational) | SPECIALIST_GUARDRAIL bullet 3 (post-Chunk-03 RES-F2 migration) |
| C10 | Memory proposal discipline (only NEW) | Review step prompt |
| C11 | Risk / downside coverage | Strategist Always-Name-One-Risk (Chunk 06 STR-F4) |
| C12 | Artifact-shape discipline (code vs config vs no-code vs sketch) | Engineer Source of Spec + Produce the Right Deliverable Shape (Chunk 06 ENG-F1) |
| C13 | Revision hygiene (no meta-commentary, no edit log) | Writer Revisions Replace Don't Annotate, Reviewer What Review Means Here, handoff wrappers |
| C14 | Direct-vs-dispatch mode discipline (team lead) | directAnswerPrompt + team_lead_decision tool description |
| C15 | Open-ended-request clarification cap (1 question) | directAnswerPrompt (Chunk 06 DIR-F2) |
| C16 | Workspace-continuation vs fresh brief | `assembleTeamLeadDecision` Workspace continuations section |
| C17 | Partial-gap detection (team has some specialists, not all) | `assembleTeamLeadDecision` partial-gap section + missingRole field |
| C18 | Stop conditions / budget exhaustion (Researcher) | Researcher Stop Conditions (Chunk 06 RES-F1) |
| C19 | Interview systemPrompt vs archetype boundary | Interview INT-F5 guidance |
| C20 | Voice/tone (anti-AI-ish openers) | voice-block.ts (single source of truth) |

### Conciseness checks

| # | Check |
|---|---|
| K1 | Total token footprint per prompt surface at realistic composition (team lead direct + PCP + memory + workspace) |
| K2 | CRITICAL / NEVER / HARD LIMIT marker count per prompt — inflation audit. Chunk 03 P4 set the discipline; verify it holds post-Chunks-04/05/06 |
| K3 | Header nesting depth (##, ###, ####) — are sections organized flatly enough that Sonnet doesn't lose rule-salience? |
| K4 | Per-rule word count — is any single rule >150 words when it could be <50? |
| K5 | Example density — Chunk 03 added 6-8 cross-domain examples per Class A/B rule. Are examples pulling their weight or just padding? |
| K6 | Redundancy across layers — does a rule appear in archetype protocol AND handoff wrapper AND voice block AND interview guidance? Collapse to one source of truth. |
| K7 | Contradiction across layers — any place where archetype says X and a wrapper / envelope / context injection says "do-X-a-different-way"? Chunk 03 P7 caught WRI-F1; audit should re-verify class-wide post-Chunk-06. |

### Prompt surfaces to audit

Complete list of files and functions. Read all, trace composition, build the coverage matrix.

| Surface | File | Role |
|---|---|---|
| Archetype behavioral protocols | `src/lib/agent-management/archetypes.ts` | 7 archetypes; `behavioralProtocol` field injected via `compileSystemPrompt` at runtime |
| SPECIALIST_GUARDRAIL | `src/lib/orchestrator/prompt-assembler.ts` (top of file) | Appended to every non-team-lead agent's system prompt |
| Team lead direct prompt | `src/lib/templates/content-team.ts` `buildBaseDirectPrompt` / `buildDirectAnswerPrompt` | Base prompt for team lead direct mode |
| Team lead decision tool | `src/lib/orchestrator/prompt-assembler.ts` `assembleTeamLeadDecision` + `TEAM_LEAD_DECISION_TOOL` | Merged routing tool (`route`, `briefs`, `kickoffMessage`, `title`, `missingRole`) |
| Decomposition tool (legacy) | `src/lib/orchestrator/prompt-assembler.ts` `DECOMPOSE_TASK_TOOL` | Legacy multi-agent dispatch, retired in Stage 4 |
| Synthesis handoff | `src/lib/orchestrator/prompt-assembler.ts` `assembleSynthesisHandoff` | Team lead presenting specialists' work |
| Review handoff | `src/lib/orchestrator/prompt-assembler.ts` `assembleReviewHandoff` | Team lead reviewing specialists' work + memory proposals |
| Agent handoff | `src/lib/orchestrator/prompt-assembler.ts` `assembleAgentHandoff` | Specialist receiving a brief (wraps archetype protocol) |
| Revision handoff | `src/lib/orchestrator/prompt-assembler.ts` `assembleRevisionHandoff` | Specialist receiving revision feedback |
| PCP block | `src/lib/orchestrator/prompt-assembler.ts` `buildPcpBlock` | User's Personal Context Profile injected as system-prompt suffix |
| Memory block | `src/lib/orchestrator/memory-selector.ts` `buildMemoryBlock` | 800-token-budgeted memory retrieval injection |
| Workspace context block | `src/lib/orchestrator/prompt-assembler.ts` `buildWorkspaceSummary` | Current pinned run summary injected at routing time |
| Voice block | `src/lib/orchestrator/voice-block.ts` `buildVoiceBlock` | Anti-AI-ish opener rules + name-awareness; appended to every conversational surface |
| Team lead interview | `src/lib/agent-management/interview-prompt.ts` `buildTeamLeadInterviewPrompt` | Onboarding flow; generates the team lead's systemPrompt |
| Specialist interview | `src/lib/agent-management/interview-prompt.ts` `buildInterviewSystemPrompt` | Agent-creation flow; generates each specialist's systemPrompt + task_family + discovery context |
| Interview modules | `src/lib/agent-management/interview-modules.ts` | Per-archetype discovery topics + example questions by user-type (scientist/marketer/consultant/small_business_owner/executive/creator/general — post-Chunk-06 expansion) |
| Gap-block step | `src/lib/orchestrator/workflow-steps.ts` (search for gap-block prompt) | Team lead handling missing-role situation |
| Failure step | `src/lib/orchestrator/workflow-steps.ts` (`sanitizeFailureReason` + failure bubble) | User-facing failure copy |
| `compileSystemPrompt` | `src/lib/orchestrator/prompt-assembler.ts` | Assembles: baseSystemPrompt (interview-generated) + Platform Context + contextSections (PCP) + archetype behavioralProtocol + voice block (for conversational surfaces). This is the FINAL prompt a specialist sees |

### Methodology — how to run the audit

This matches `plans/modular-audit-findings.md`'s six-dimension framework and discipline.

1. **Read every surface.** Don't skim. Mark the role of each prompt (who reads it, what decision it supports, what invariants it's trying to preserve).

2. **Build a coverage matrix.** One row per degradation class (C1-C20), one column per prompt surface. Cell = which rule in which layer owns it. Empty cells = unowned classes. Multi-cell rows = redundancy candidates.

3. **Build a redundancy matrix.** For each multi-cell row in the coverage matrix, ask: are the layers complementary (e.g., C2 deliberately fires at multiple specialist archetypes) OR duplicating (e.g., same rule appears in both GUARDRAIL AND archetype AND handoff wrapper)? Duplicates drift.

4. **Build a contradiction matrix.** For each pair of layers that might simultaneously be in-prompt, look for contradictory rules. Specific pairs to check:
   - archetype protocol × handoff envelope (assembleAgentHandoff, assembleRevisionHandoff, assembleReviewHandoff, assembleSynthesisHandoff) → Chunk 03 P7 precedent
   - archetype protocol × SPECIALIST_GUARDRAIL → Chunk 03 P5 precedent
   - archetype protocol × interview-generated systemPrompt → INT-F5 precedent
   - voice block × archetype protocol → voice-block.ts single-source precedent
   - directAnswerPrompt × team_lead_decision tool description → DIR-F1 precedent (Chunk 03)
   - team lead synthesis prompt × Reviewer prompt (both are team-lead-voiced; do they align?)

5. **Build a signal-to-noise tally.** Per prompt surface, count CRITICAL / NEVER / HARD LIMIT markers. Chunk 03 set the discipline: ONE CRITICAL per prompt, reserved for the load-bearing-rule. Verify adherence after Chunks 04-06.

6. **Trace composition at realistic scale.** For each user-facing surface, construct the full composed prompt at realistic input sizes:
   - Team lead direct: base + voice block + PCP (full 14-section, ~1.2k tokens) + memory block (800 tokens at cap) + workspace summary (~200 tokens)
   - Specialist dispatch (Researcher): interview-generated systemPrompt (~250 tokens) + Platform Context + PCP + archetype protocol (Researcher is the biggest — count it) + SPECIALIST_GUARDRAIL + voice block (no — specialists don't get voice) + handoff envelope (brief + downstreamNote + context)
   - Team lead review: base + voice block + PCP + memory block + specialist outputs (variable size) + review handoff rules

   Check: total token budget, cache-boundary alignment (Anthropic cache has breakpoints), any surface approaching context-window-pressure where attention degrades.

7. **Stress-test scenarios.** For each degradation class, construct a scenario where the class should fire and trace whether the prompt actually catches it. Examples:
   - C1 silent substitution: user asks for "research on the Apple M5 chip benchmarks." Exa returns no authoritative M5 results (hypothetical). Does the Researcher prompt actually force "I couldn't verify M5 — did you mean M4?" rather than silently substituting M4 data?
   - C2 Class A: user asks "what's the current Fed rate?" (no temporal keyword, but time-varying subject). Does the Researcher Freshness Check correctly classify as Class A via subject-only trigger, not keyword-gated?
   - C4 temporal preservation: user asks "latest Intel chip lineup" — does `assembleTeamLeadDecision` preserve "latest" in the brief's `task` field verbatim?
   - C7 BLUF: user asks "analyze my Q3." Does Analyst actually lead with the answer, or does it still front-load methodology?
   - C17 partial-gap: user has no Writer on team, asks "research X and write a blog." Does team-lead-decision dispatch ONLY Researcher + set `missingRole="writer"`, or silently run Researcher alone expecting synthesis to cover the blog?

8. **Write findings.** Per-finding format matches `modular-audit-findings.md`:
   - **ID** (e.g., PA2-F1 for "prompt audit 2, finding 1")
   - **Severity** (P0 user-visible live bug / P1 ships-before-beta / P2 pre-scale / P3 hygiene)
   - **File + line**
   - **Scenario** (concrete reproduction)
   - **Predicted wrong output**
   - **Root cause** (single paragraph — redundancy, contradiction, weak trigger, wrong layer, whatever)
   - **Architectural fix** (specific rewrite; paste the proposed replacement text)
   - **Upstream/downstream impact check** (which other rules / layers / callers are affected)
   - **Sibling-site check** (did you grep for the pattern elsewhere? Which hits did you confirm were clean vs also-buggy?)
   - **How to test the fix works** (preview scenarios, unit test if applicable)

9. **Explicit "Ruled Out" section.** For each thing you investigated and did NOT flag as a finding, explain why. Saves the next auditor from re-litigating.

### What the audit produces

A single document at `plans/prompt-audit-2/findings.md` (create the directory + file). Structure:

```
# Prompt Audit 2 — findings

## 1. Executive summary
(Top-level counts per severity. Top 3 highest-impact findings. Overall state.)

## 2. Coverage matrix
(Degradation class × prompt surface table)

## 3. Redundancy matrix
## 4. Contradiction matrix
## 5. Signal-to-noise tally (per-surface CRITICAL/NEVER counts)
## 6. Per-surface findings
### 6.1 Archetypes (Researcher / Writer / Analyst / Strategist / Engineer / Reviewer / Team Lead)
### 6.2 SPECIALIST_GUARDRAIL
### 6.3 Team lead direct prompt
### 6.4 assembleTeamLeadDecision
### 6.5 Synthesis handoff
### 6.6 Review handoff
### 6.7 Agent handoff / Revision handoff
### 6.8 Voice block
### 6.9 Interview prompts
### 6.10 Gap-block + Failure step
## 7. Composition pressure findings (token budget, cache alignment)
## 8. Stress-test results
## 9. Ruled out (with reasons)
## 10. Recommended fix grouping (which findings should batch together as a follow-up chunk)
```

Matches the existing `modular-audit-findings.md` shape.

### Scope — what NOT to do

- **Do not edit code.** Audit output is a findings doc only.
- **Do not re-audit things Chunk 03 or Chunk 06 already shipped** unless you have a concrete reason to believe the edit regressed. Chunks 03 (8 patterns) and 06 (15 edits) are post-rewrite; assume they're correct as shipped and audit the CURRENT state.
- **Do not expand scope to agent-execution, memory retrieval ranking, tool config, WDK steps, or any non-prompt concerns.** Track A (code) was audited in `modular-audit-findings.md`. This is a prompt-only re-audit.
- **Do not weaken an existing invariant** without a proof-of-drift argument. If Chunk 03 added a rule, the burden is on the audit to show it's broken; default is to preserve it.
- **Don't add new CRITICAL markers.** The discipline from P4 is "reserve CRITICAL for the smallest set of must-not-fail rules." If you identify a weak trigger, the first question is whether the owning rule can be re-phrased, re-located, or re-examplified; the LAST resort is CRITICAL-marking.

---

## 4. Key files and locations

### Read these first (essential context)

- `CLAUDE.md` — full Live Invariants section, especially `Prompts` + `Voice` subsections.
- `plans/modular-audit-findings.md` — the first audit. Methodology, style, finding format. § 4 is the prompt audit.
- `plans/fix-sprint-from-audit/` — the 6 chunks that addressed the first audit. Read `01-*` through `06-*` `plan.md` files to see what was shipped.
- `docs/handoff-next-chunk.md` — prior handoff (now stale but shows style).

### Working directory

- Repo: `C:\Users\Kyle\.claude\projects\trellis`
- Branch: `fix-sprint/06-hygiene-cleanup` currently checked out (PR #16). You can either:
  - Stay on this branch while auditing (findings are in a separate doc, don't modify source).
  - Switch to `main` if you want to audit the post-Chunk-05 state cleanly. `main` = 73ad0cb. Note: on main you'll miss Chunk 06's edits (archetype RES-F1/WRI-F3/ENG-F1/STR-F4 rewrites + TLD/RVW cleanups + interview INT-F1/3/4/5/6 + DIR-F2 + CLAUDE.md Custom removal). Most audits should run on the branch to reflect what WILL ship if PR #16 merges.

Recommended: audit on the branch (`fix-sprint/06-hygiene-cleanup`). If any finding would force a Chunk 06 commit revision, flag explicitly so Kyle can decide whether to revise on-branch or ship as-is and fix in a follow-up chunk.

### Where fixes will land after the audit

Two options; Kyle decides:

(A) **If findings are small (~5 or fewer P2/P3 items):** land on `fix-sprint/06-hygiene-cleanup` before merge. Same branch, 1-3 additional commits, PR #16 gets updated. The "budget" wording fix Kyle flagged earlier lands in the same batch.

(B) **If findings are substantial (>5, or include P0/P1):** separate branch `fix-sprint/07-prompt-audit-2` (or `fix-sprint/prompt-audit-2-followup`). Merge Chunk 06 as-is; land audit fixes as a new chunk.

Default lean: (A) if the total finding count is small. (B) if Kyle triggers it.

---

## 5. After the audit ships — what's next

### If audit produces findings

1. Kyle reviews the findings doc.
2. Kyle picks option (A) or (B) above.
3. For each finding Kyle greenlights, write a scoped commit on the chosen branch.
4. Run typecheck + tests after each commit.
5. Update the findings doc with status (e.g., "addressed in commit abc1234" / "deferred / "Kyle declined").

### If audit produces no meaningful findings

1. Note the clean state in the audit doc.
2. Ship the "budget" wording cleanup (the one-commit fix Kyle pre-flagged) on the branch.
3. Kyle preview-verifies PR #16.
4. Merge.

### After merge

- Standard docs-rotation PR: roll Chunk 06 + any audit-2 findings into CLAUDE.md Recent Changes; rotate Chunk 03 to build-history.md. See `docs/handoff-next-chunk.md` § 5 for the template.
- Then: Stage 3.5 (parallel auto-mode dispatch + `@workflow/vitest` integration tests) OR Stage 4 (legacy retirement) OR Sprint M (memory upgrade). Kyle picks.

---

## 6. Known gotchas

### "Budget" already means something in CLAUDE.md

CLAUDE.md mentions "token budget enforcement" in Active Known Gaps #2 (Sprint M.5 backlog). That's per-user-per-day cost-governance language — NOT related to today's per-run tool-call `max_uses: 10 / max_uses: 8` limits in `src/lib/tools/registry.ts`. When the audit references "budget," disambiguate explicitly: prefer "per-run tool-call allowance" or "max_uses cap" for Anthropic server-tool limits, and reserve "budget" for Sprint M.5 cost concepts.

### The `max_uses` numbers are hardcoded in prompt text

Researcher archetype hardcodes "max 10 calls per run" (web_search) and "max 8 calls per run" (web_fetch) in the Tool Use sub-section. The RES-F1 Stop Conditions then hardcodes "8 of 10" and "6 of 8" as the 80% stop threshold. Both reference the same `src/lib/tools/registry.ts` source-of-truth constants but aren't dynamically pulled. The audit's § 6.1.1 Researcher should note this as a technical-debt observation — not a finding unless drift already happened.

### Interview-generated prompts are runtime-only — you can't statically audit them

`buildInterviewSystemPrompt` generates Sonnet-produced text that becomes each specialist's `systemPrompt` field in DB. You can audit the PROMPT that asks Sonnet to generate the systemPrompt (INT-F5-style audit), but you can't audit the actual generated text — it varies per user, per interview, per Sonnet call. Scope accordingly: audit the generator's guardrails, not the generated output.

### Voice block is appended ONLY at conversational surfaces

Per CLAUDE.md invariant: "Voice block injected ONLY at conversation-mode surfaces (team lead direct, review, synthesis, team-lead interview, specialist interview). Specialist dispatch + revision bypass it — they produce deliverables, not chat." Audit findings about voice rules must respect this boundary — don't propose adding voice block to dispatch surfaces.

### Tests pin specific strings — don't break them accidentally

Test pins on `src/lib/orchestrator/__tests__/prompt-assembler.test.ts` include:
- `"## About This User"` (PCP header presence)
- `"## What You Remember"` (memory header presence)
- `"only propose memories that are NEW"` (RVW-F2 substring)
- `"RESEARCH QUALITY CHECK"` (Reviewer research-specific block)
- `"Workspace Context"` (workspace summary header)
- `"SPECIALIST_GUARDRAIL"` (presence in non-team-lead prompts, inferred via `"Specialist Rules"` header)
- Various `"CONTINUATION briefs"`, `"## Decision Framework"`, `"route"`, `"missingRole"`, `"tool-choice"` structural pins

Audit fix proposals must either preserve these substrings or flag the required test update alongside the fix.

### CLAUDE.md is gigantic

Skim it once. Then for each surface you audit, grep CLAUDE.md for the relevant invariant. Trying to hold the whole invariant list in your head = drift.

### Some prompt edits can't be unit-tested

Prompt content changes (e.g., "change this paragraph's phrasing") don't have vitest-level regression coverage. The backstops are:
- Structure pins (header presence, section order)
- Preview testing by Kyle (real user scenarios on Vercel)
- CLAUDE.md invariants (written contracts Kyle enforces at PR review)

When an audit finding proposes a content change with no structure-pin coverage, flag it explicitly: "Preview-verify only; no unit test feasible."

---

## 7. Quick-start sequence for picking this up

1. Read CLAUDE.md top-to-bottom (~3500 words).
2. Read `plans/modular-audit-findings.md` — especially § 4 (the first prompt audit) and § 5 (watched patterns / ruled out).
3. Read the 6 chunks' plans at `plans/fix-sprint-from-audit/` to understand what WAS shipped.
4. `git fetch origin && git checkout fix-sprint/06-hygiene-cleanup && git pull` (or stay wherever you are — the audit is read-only).
5. `mkdir -p plans/prompt-audit-2 && touch plans/prompt-audit-2/findings.md`. Start the doc with the executive-summary stub and fill in as you go.
6. Work through the prompt surfaces in § 3's "Prompt surfaces to audit" table. Take each surface → read → trace → matrix-fill → stress-test.
7. For any finding that would require a Chunk-06 commit revision, stop and write a question to `plans/prompt-audit-2/agent-questions.md` for Kyle's call.
8. When done, write the executive summary last. Hand back to Kyle with: "Prompt audit 2 complete. N findings (M P0/P1, K P2/P3). Recommending option (A)/(B) for fix landing. See `plans/prompt-audit-2/findings.md`."

---

## 8. When to escalate

Pause the audit and write to `plans/prompt-audit-2/agent-questions.md` for:

- **A finding would force a Chunk 06 commit revision AND is ambiguous.** If the audit catches something Chunk 06 introduced and the fix is obvious, propose in the doc. If it's ambiguous (Chunk 06's rewrite might still be better than the audit's proposed re-rewrite), ask.
- **You discover a Chunk 06 bug that would break live behavior.** Treat as P0 — stop everything, notify Kyle.
- **The composition-pressure audit (§ 3 methodology item 6) reveals a realistic surface > 150K tokens.** That's cache-pressure territory; architectural decision needed.
- **A finding contradicts a Live Invariant in CLAUDE.md and you think the invariant is wrong.** Don't just weaken the invariant — write the case for revising it and ask.
- **The audit scope feels like it's growing past a reasonable one-session effort.** Kyle's `feedback_timeline_not_a_constraint.md` applies in reverse here too: big scope is fine if justified by findings, but "I'm drifting into runtime/state/code" signals a scope violation.

---

## 9. Sanity check before handing back

Before claiming the audit complete:

- [ ] All 17 prompt surfaces in § 3's table read + entered in matrices.
- [ ] Coverage matrix covers all 20 degradation classes (C1-C20).
- [ ] Redundancy + contradiction matrices built.
- [ ] Signal-to-noise tally complete per surface.
- [ ] At least 5 stress-test scenarios traced + documented.
- [ ] Composition-pressure check done for team lead direct AND specialist dispatch surfaces.
- [ ] Ruled-out section populated (don't leave empty).
- [ ] Recommended fix grouping included.
- [ ] No source code edits in this task (check `git status`).
- [ ] If the audit concluded clean, say so explicitly. "No findings" is a valid outcome.
- [ ] Hand back to Kyle with the summary format in § 7.

Good luck. The goal is a crisp, actionable findings doc. If Chunk 03 and Chunk 06 did their jobs, the audit should find fewer things than the original audit — and the ones it finds should be higher-leverage.
