"use client";

import { useState } from "react";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";
import type { AgentTemplate } from "@/lib/shared-types/team";
import { MemoryNotebook } from "./MemoryNotebook";

/**
 * memory-surfaces-atmospheric: the inline right pane on the /team page.
 *
 * Replaces the slide-in AgentDetailPanel for read mode. Always visible
 * when an agent is selected on the team page's split layout. Two tabs:
 *
 *   - Notebook (default): MemoryNotebook with Recently learned + What
 *     [Agent] Knows About You sections.
 *   - Profile: existing read-only sections (Domain, Personality, How
 *     They Work, Trigger Phrases, Work Process, Gotchas, Example
 *     Requests, Created Via, System Prompt).
 *
 * Edit button calls back to the parent which opens AgentDetailPanel
 * in editor mode (initialEditing={true}). Inline edit will replace the
 * modal in a follow-up.
 */
export function AgentDetailInline({
  agent,
  onEdit,
}: {
  agent: AgentTemplate;
  onEdit: () => void;
}) {
  const [tab, setTab] = useState<"notebook" | "profile">("notebook");
  const [promptExpanded, setPromptExpanded] = useState(false);

  const archetype = agent.archetype ? ARCHETYPES[agent.archetype] : null;
  const color = archetype?.color ?? "#A3B18A";
  const emoji = agent.avatarEmoji ?? archetype?.emoji ?? "✦";
  const isDefault =
    agent.id === "researcher" || agent.id === "writer" || agent.id === "reviewer";

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--color-bg-primary)]">
      {/* Header band — archetype color */}
      <div
        className="relative flex flex-col items-center pb-7 pt-9 text-center"
        style={{ backgroundColor: color }}
      >
        <button
          onClick={onEdit}
          className="absolute right-4 top-4 rounded-full border px-3 py-1 text-xs font-medium text-white/95 transition-colors hover:bg-white/15"
          style={{
            borderColor: "rgba(255,255,255,0.3)",
            backgroundColor: "rgba(255,255,255,0.12)",
            backdropFilter: "blur(4px)",
            transitionDuration: "var(--duration-micro)",
          }}
          aria-label={`Edit ${agent.name}`}
        >
          ✎ Edit
        </button>
        <div className="mb-2.5 text-[52px] leading-none">{emoji}</div>
        <div className="font-[family-name:var(--font-display)] text-2xl font-bold leading-tight text-white">
          {agent.name}
        </div>
        {archetype && (
          <div className="mt-1.5 text-[11px] uppercase tracking-[0.18em] text-white/75">
            {archetype.name}
          </div>
        )}
        <div className="mt-2.5 rounded-full bg-white/20 px-3 py-1 text-[11px] font-medium text-white">
          {agent.role}
        </div>
      </div>

      {/* Tabs */}
      <div
        className="flex gap-0 border-b px-5"
        style={{
          backgroundColor: "var(--color-bg-elevated)",
          borderColor: "var(--color-border-subtle)",
        }}
      >
        <TabButton
          label="Notebook"
          active={tab === "notebook"}
          color={color}
          onClick={() => setTab("notebook")}
          showLeaf
        />
        <TabButton
          label="Profile"
          active={tab === "profile"}
          color={color}
          onClick={() => setTab("profile")}
        />
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto px-5 py-5">
        {tab === "notebook" ? (
          <MemoryNotebook agent={agent} archetypeColor={color} />
        ) : (
          <ProfileReadOnly
            agent={agent}
            color={color}
            promptExpanded={promptExpanded}
            onTogglePrompt={() => setPromptExpanded((v) => !v)}
            isDefault={isDefault}
          />
        )}
      </div>

      {/* Footer */}
      <div
        className="flex items-center justify-between border-t px-5 py-3"
        style={{
          borderColor: "var(--color-border-subtle)",
          backgroundColor: "var(--color-bg-elevated)",
        }}
      >
        <div className="text-[11px] text-text-secondary">Level 1 · New Teammate</div>
        <button
          onClick={onEdit}
          className="text-[12px] font-medium transition-colors hover:opacity-80"
          style={{ color, transitionDuration: "var(--duration-micro)" }}
        >
          Edit Agent →
        </button>
      </div>
    </div>
  );
}

function TabButton({
  label,
  active,
  color,
  onClick,
  showLeaf,
}: {
  label: string;
  active: boolean;
  color: string;
  onClick: () => void;
  showLeaf?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className="relative flex items-center gap-1.5 px-3 py-2.5 text-[12px] transition-colors"
      style={{
        color: active ? color : "var(--color-text-secondary)",
        fontWeight: active ? 600 : 500,
        borderBottom: `2px solid ${active ? color : "transparent"}`,
        transitionDuration: "var(--duration-micro)",
      }}
    >
      {showLeaf && (
        <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M2 10c0-4 4-8 8-8 0 4-4 8-8 8z"
            stroke="currentColor"
            strokeWidth="0.85"
            strokeLinejoin="round"
            fill="rgba(163,177,138,0.45)"
          />
          <path
            d="M2.4 9.6 L6 6"
            stroke="currentColor"
            strokeWidth="0.85"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      )}
      {label}
    </button>
  );
}

function ProfileReadOnly({
  agent,
  color,
  promptExpanded,
  onTogglePrompt,
  isDefault,
}: {
  agent: AgentTemplate;
  color: string;
  promptExpanded: boolean;
  onTogglePrompt: () => void;
  isDefault: boolean;
}) {
  const archetype = agent.archetype ? ARCHETYPES[agent.archetype] : null;

  return (
    <div>
      {agent.domain && (
        <Section label="Domain" color={color}>
          <p className="text-sm leading-relaxed text-text-primary">{agent.domain}</p>
        </Section>
      )}
      {agent.personalitySummary && (
        <Section label="Personality" color={color}>
          <p className="text-sm italic leading-relaxed text-text-secondary">
            {agent.personalitySummary}
          </p>
        </Section>
      )}
      {archetype && (
        <Section label="How They Work" color={color}>
          <p className="text-sm leading-relaxed text-text-secondary">{archetype.workPattern}</p>
        </Section>
      )}
      {agent.triggerPhrases && agent.triggerPhrases.length > 0 && (
        <Section label="Trigger Phrases" color={color}>
          <div className="flex flex-wrap gap-1.5">
            {agent.triggerPhrases.map((phrase, i) => (
              <span
                key={i}
                className="rounded-full px-2.5 py-0.5 text-[12px] font-medium"
                style={{ backgroundColor: `${color}15`, color }}
              >
                {phrase}
              </span>
            ))}
          </div>
        </Section>
      )}
      {agent.steps && (
        <Section label="Work Process" color={color}>
          <pre className="whitespace-pre-wrap text-sm leading-relaxed text-text-secondary font-[family-name:var(--font-body)]">
            {agent.steps}
          </pre>
        </Section>
      )}
      {agent.gotchas && (
        <Section label="Gotchas" color={color}>
          <p className="text-sm leading-relaxed text-text-secondary">{agent.gotchas}</p>
        </Section>
      )}
      {agent.inputExamples && agent.inputExamples.length > 0 && (
        <Section label="Example Requests" color={color}>
          <ul className="space-y-1">
            {agent.inputExamples.map((ex, i) => (
              <li key={i} className="text-sm text-text-secondary before:content-['•_']">
                {ex}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section label="Created Via" color={color}>
        <div
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium"
          style={{ backgroundColor: `${color}15`, color }}
        >
          {isDefault ? "🌱 Default Template" : "🎤 Interview"}
        </div>
      </Section>
      <Section label="System Prompt" color={color}>
        <button
          onClick={onTogglePrompt}
          className="mb-2 flex items-center gap-2 text-[12px] font-medium transition-colors"
          style={{ color }}
        >
          <span>{promptExpanded ? "▼" : "▶"}</span>
          {promptExpanded ? "Hide prompt" : "View full prompt"}
        </button>
        {promptExpanded && (
          <pre className="overflow-hidden rounded-xl bg-bg-surface p-4 font-[family-name:var(--font-mono)] text-[11px] leading-relaxed text-text-secondary whitespace-pre-wrap">
            {agent.systemPrompt}
          </pre>
        )}
      </Section>
    </div>
  );
}

function Section({
  label,
  color,
  children,
}: {
  label: string;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-5">
      <div
        className="mb-2 text-[10px] font-semibold uppercase tracking-[0.15em]"
        style={{ color }}
      >
        {label}
      </div>
      {children}
    </div>
  );
}
