# Trellis — Strategic Positioning

A narrative lens, not a build plan. Read this when making UX judgment calls that affect tone, what to emphasize in product surfaces, or whether a new feature belongs.

---

## Strategic Pillars

### 1. Visible multi-agent coordination (the ownable claim)

The ownable claim is NOT "AI that shows its work" or "transparent AI." Every AI tool now claims some version of transparency — Simon Willison writes about it, Ethan Mollick's centaur-workflow thesis is adjacent, every startup pitch includes some version of the line. Generic transparency is a crowded pool.

The claim that's actually defensible is **visible multi-agent coordination** — Trellis is the only tool where users *see a team of agents coordinating in real time*. The Team Lead performs executive function in front of the user: decomposing ambiguous requests into scoped briefs, routing work to the right specialist, reviewing output against the brief, asking clarifying questions. Cowork, ChatGPT Agents, Manus all hide orchestration for a smoother single-agent feel. Trellis reveals it.

**Frame the pedagogical effect as a side effect, not a core claim.** Users do get sharper at their own work over time (seeing executive function performed repeatedly teaches it), but "AI that makes you smarter" is subtly patronizing and fights the core productivity promise. Keep the message focused on outcomes ("better output, less back-and-forth, a team that learns you") and let the side effect happen quietly.

**Why this framing matters operationally:** it clarifies when we're defensive vs. differentiated. If a competitor launches "transparent AI," that's neutral — we're competing on the same axis they're copying. If a competitor launches "multi-agent AI you can watch coordinate," that's a direct attack on the moat. The sharper positioning tells us which announcements actually threaten us.

### 2. FUN as a strategic pillar, not a vibe

The ICP (marketers, small business owners, consultants, creators) is emotionally driven and screenshot-prone. Pattern recognition from adjacent wins:
- Linear vs. Jira
- Figma vs. older design tools
- Notion vs. Evernote

Same jobs, same fundamental capabilities. The delightful one won.

**Caveat (load-bearing):** Linear and Figma didn't win on visual novelty. They won on UX quality — clarity, speed, craft, the sense that the tool respects your time. FUN is the compounding effect of sustained quality, not one-time demo flourishes. Some of the most-screenshotted AI products have mediocre week-4 retention because they optimized for novelty over substance.

**How this pillar applies to feature decisions:**
- Animations serve clarity (the vine-like handoff shows where work is flowing) — not spectacle.
- Trading cards feel crafted, not generic — because identity is a retention mechanism.
- Live Task Web UI (Sprint BM-Graph) is explicitly **conditional** precisely because visual novelty without retention would betray this pillar. Ship it when engagement evidence or a marketing moment justifies it, not speculatively.

### 3. Competitive moat (three layers)

1. **Architectural** — modular monolith with strict Layer 2 isolation + adapter independence. Swapping LLM providers, adding integrations, extracting to microservices are all one-file changes. Competitors built on monolithic agent frameworks can't match this without a rewrite.
2. **Identity** — named team, persistent agent identity via trading cards, agents that earn XP and level up, memory attributed to the specific agent that learned it. ChatGPT is one assistant; Trellis is a team with relationships. This is structurally impossible for single-assistant products to replicate.
3. **Transparency-of-coordination** — distinct from generic transparency (see pillar 1). Cowork hides orchestration; Trellis reveals it. Same fundamental capability, different emotional contract.

All three compound. Architecture makes integrations cheap, identity makes agents feel owned, transparency makes the team feel real. Each reinforces the others.

---

## Universality principle (conditional, load-bearing when fired)

Brainstorm Mode's graph + drawer + edit-as-signal must work across EVERY task type — writing, coding, data/analysis, research, strategy — not writing-only. A writing-only framing collapses the architectural bet and fragments the product into "writing mode" vs. "code mode" when Sprint 5 ships runtime.

**The principle is conditional.** It fires when:
- Sprint 5 ships runtime / artifact rendering, OR
- Sprint BM-Graph is greenlit (a node graph for one content type would be absurd), OR
- Sprint BM-Core lands *after* Sprints 5/6 and the workspace panel already renders non-text content.

**Until one of those fires:** BM-Core can ship text-only via the existing workspace panel without violating the principle. Pre-engineering an adapter framework ahead of need would be over-engineering.

**When one fires:** the panel (BM-Core) or drawer (BM-Graph) uses a content-type adapter pattern mirroring Sprint 4 Tool Registry. Each adapter renders + edits its content type; the panel/graph stays uniform across task types. One interface pattern across the product.

---

## How this doc is used

Read this when:
- Writing marketing copy, landing pages, or pitch materials — the positioning language is here.
- Deciding whether a new feature fits — does it reinforce pillar 1, 2, or 3? If not, it's a diversion.
- Making tone calls — generic transparency language is a red flag; multi-agent specificity is correct.
- Scoping a cross-content-type feature — check the universality principle gates.

Do NOT read this to find out what to build next (→ `docs/roadmap-post-phase11.md`) or why a past decision was made (→ `docs/design-decisions.md`). This doc is a lens, not a plan.
