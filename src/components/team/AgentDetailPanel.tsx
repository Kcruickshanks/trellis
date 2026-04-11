"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";
import type { AgentTemplate } from "@/lib/shared-types/team";

interface AgentDetailPanelProps {
  agent: AgentTemplate | null;
  onClose: () => void;
  onAgentUpdated?: () => void;
  onAgentDeleted?: () => void;
}

export function AgentDetailPanel({ agent, onClose, onAgentUpdated, onAgentDeleted }: AgentDetailPanelProps) {
  const [promptExpanded, setPromptExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Editable fields
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("");
  const [editDomain, setEditDomain] = useState("");
  const [editPersonality, setEditPersonality] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [editSteps, setEditSteps] = useState("");
  const [editGotchas, setEditGotchas] = useState("");
  const [editTriggers, setEditTriggers] = useState("");
  const [editInputExamples, setEditInputExamples] = useState("");

  // Reset state when agent changes
  useEffect(() => {
    setEditing(false);
    setPromptExpanded(false);
    setConfirmDelete(false);
  }, [agent?.id]);

  function enterEditMode() {
    if (!agent) return;
    setEditName(agent.name);
    setEditRole(agent.role);
    setEditDomain(agent.domain ?? "");
    setEditPersonality(agent.personalitySummary ?? "");
    setEditPrompt(agent.systemPrompt);
    setEditSteps(agent.steps ?? "");
    setEditGotchas(agent.gotchas ?? "");
    setEditTriggers((agent.triggerPhrases ?? []).join(", "));
    setEditInputExamples((agent.inputExamples ?? []).join("\n"));
    setEditing(true);
    setPromptExpanded(true);
  }

  async function handleSave() {
    if (!agent) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: editName,
        role: editRole,
        domain: editDomain,
        personalitySummary: editPersonality,
        systemPrompt: editPrompt,
        steps: editSteps,
        gotchas: editGotchas,
        triggerPhrases: editTriggers.split(",").map((s) => s.trim()).filter(Boolean),
        inputExamples: editInputExamples.split("\n").map((s) => s.trim()).filter(Boolean),
      };

      const res = await fetch(`/api/team/${agent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to update");
      }

      toast.success(`${editName} updated`);
      setEditing(false);
      onAgentUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save changes");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!agent) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/team/${agent.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to delete");
      }
      toast.success(`${agent.name} removed from team`);
      onClose();
      onAgentDeleted?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete agent");
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  const archetype = agent?.archetype ? ARCHETYPES[agent.archetype] : null;
  const color = archetype?.color ?? "#A3B18A";
  const emoji = agent?.avatarEmoji ?? archetype?.emoji ?? "✦";
  const isTeamLead = agent?.isTeamLead ?? false;

  return (
    <AnimatePresence>
      {agent && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[2px]"
            onClick={onClose}
          />

          {/* Panel */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 300 }}
            className="fixed right-0 top-0 z-50 flex h-full w-full max-w-[440px] flex-col overflow-hidden bg-[var(--color-bg-primary)] shadow-2xl"
          >
            {/* Panel Header */}
            <div
              className="relative flex flex-col items-center pb-8 pt-10 text-center"
              style={{ backgroundColor: color }}
            >
              <button
                onClick={onClose}
                className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white/80 transition-colors hover:bg-white/30 hover:text-white"
              >
                ✕
              </button>
              <div className="mb-3 text-[56px] leading-none">{emoji}</div>
              {editing ? (
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="bg-white/20 text-white text-center font-[family-name:var(--font-display)] text-2xl font-bold rounded-lg px-3 py-1 border border-white/30 outline-none placeholder:text-white/50"
                  placeholder="Agent name"
                />
              ) : (
                <div className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                  {agent.name}
                </div>
              )}
              {archetype && (
                <div className="mt-1.5 text-[11px] uppercase tracking-[0.2em] text-white/70">
                  {archetype.name}
                </div>
              )}
              {editing ? (
                <input
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  className="mt-2 bg-white/20 text-white text-center text-[11px] font-medium rounded-full px-3 py-1 border border-white/30 outline-none placeholder:text-white/50"
                  placeholder="Role"
                />
              ) : (
                <div className="mt-2 rounded-full bg-white/20 px-3 py-1 text-[11px] font-medium text-white">
                  {agent.role}
                </div>
              )}
            </div>

            {/* Panel Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {/* Domain */}
              <Section label="Domain" color={color}>
                {editing ? (
                  <input
                    value={editDomain}
                    onChange={(e) => setEditDomain(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-sm text-text-primary outline-none focus:ring-2 focus:ring-accent-primary/20"
                    placeholder="e.g., healthcare, marketing, finance"
                  />
                ) : agent.domain ? (
                  <p className="text-sm leading-relaxed text-[var(--color-text-primary)]">
                    {agent.domain}
                  </p>
                ) : (
                  <p className="text-sm italic text-text-secondary">Not set</p>
                )}
              </Section>

              {/* Personality */}
              <Section label="Personality" color={color}>
                {editing ? (
                  <textarea
                    value={editPersonality}
                    onChange={(e) => setEditPersonality(e.target.value)}
                    rows={2}
                    className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-sm text-text-primary outline-none focus:ring-2 focus:ring-accent-primary/20 resize-none"
                    placeholder="How this agent communicates"
                  />
                ) : agent.personalitySummary ? (
                  <p className="text-sm italic leading-relaxed text-[var(--color-text-secondary)]">
                    {agent.personalitySummary}
                  </p>
                ) : (
                  <p className="text-sm italic text-text-secondary">Not set</p>
                )}
              </Section>

              {/* Archetype work pattern */}
              {archetype && !editing && (
                <Section label="How They Work" color={color}>
                  <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">
                    {archetype.workPattern}
                  </p>
                </Section>
              )}

              {/* Structured Fields */}
              {(agent.triggerPhrases?.length || agent.steps || agent.gotchas || agent.inputExamples?.length || editing) && (
                <>
                  {/* Trigger Phrases */}
                  <Section label="Trigger Phrases" color={color}>
                    {editing ? (
                      <input
                        value={editTriggers}
                        onChange={(e) => setEditTriggers(e.target.value)}
                        className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-sm text-text-primary outline-none focus:ring-2 focus:ring-accent-primary/20"
                        placeholder="research, investigate, look into (comma-separated)"
                      />
                    ) : agent.triggerPhrases?.length ? (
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
                    ) : (
                      <p className="text-sm italic text-text-secondary">None defined</p>
                    )}
                  </Section>

                  {/* Steps */}
                  {(agent.steps || editing) && (
                    <Section label="Work Process" color={color}>
                      {editing ? (
                        <textarea
                          value={editSteps}
                          onChange={(e) => setEditSteps(e.target.value)}
                          rows={4}
                          className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-sm text-text-primary outline-none focus:ring-2 focus:ring-accent-primary/20 resize-none font-mono text-[12px]"
                          placeholder="1. First step&#10;2. Second step&#10;3. Third step"
                        />
                      ) : (
                        <pre className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--color-text-secondary)] font-[family-name:var(--font-body)]">
                          {agent.steps}
                        </pre>
                      )}
                    </Section>
                  )}

                  {/* Gotchas */}
                  {(agent.gotchas || editing) && (
                    <Section label="Gotchas" color={color}>
                      {editing ? (
                        <textarea
                          value={editGotchas}
                          onChange={(e) => setEditGotchas(e.target.value)}
                          rows={3}
                          className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-sm text-text-primary outline-none focus:ring-2 focus:ring-accent-primary/20 resize-none"
                          placeholder="Things this agent should avoid"
                        />
                      ) : (
                        <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">
                          {agent.gotchas}
                        </p>
                      )}
                    </Section>
                  )}

                  {/* Input Examples */}
                  {(agent.inputExamples?.length || editing) && (
                    <Section label="Example Requests" color={color}>
                      {editing ? (
                        <textarea
                          value={editInputExamples}
                          onChange={(e) => setEditInputExamples(e.target.value)}
                          rows={3}
                          className="w-full rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-sm text-text-primary outline-none focus:ring-2 focus:ring-accent-primary/20 resize-none font-mono text-[12px]"
                          placeholder="One example per line"
                        />
                      ) : (
                        <ul className="space-y-1">
                          {(agent.inputExamples ?? []).map((ex, i) => (
                            <li key={i} className="text-sm text-[var(--color-text-secondary)] before:content-['•_']">
                              {ex}
                            </li>
                          ))}
                        </ul>
                      )}
                    </Section>
                  )}
                </>
              )}

              {/* Origin badge (read-only) */}
              {!editing && (
                <Section label="Created Via" color={color}>
                  <div
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium"
                    style={{ backgroundColor: `${color}15`, color }}
                  >
                    {agent.id === "researcher" || agent.id === "writer" || agent.id === "reviewer"
                      ? "🌱 Default Template"
                      : "🎤 Interview"}
                  </div>
                </Section>
              )}

              {/* System Prompt */}
              <Section label="System Prompt" color={color}>
                {!editing && (
                  <button
                    onClick={() => setPromptExpanded((v) => !v)}
                    className="mb-2 flex items-center gap-2 text-[12px] font-medium transition-colors"
                    style={{ color }}
                  >
                    <span>{promptExpanded ? "▼" : "▶"}</span>
                    {promptExpanded ? "Hide prompt" : "View full prompt"}
                  </button>
                )}
                <AnimatePresence>
                  {(promptExpanded || editing) && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.25 }}
                      className="overflow-hidden"
                    >
                      {editing ? (
                        <textarea
                          value={editPrompt}
                          onChange={(e) => setEditPrompt(e.target.value)}
                          rows={12}
                          className="w-full rounded-xl bg-[var(--color-bg-surface)] p-4 font-[family-name:var(--font-mono)] text-[11px] leading-relaxed text-[var(--color-text-secondary)] border border-border-subtle outline-none focus:ring-2 focus:ring-accent-primary/20 resize-y"
                        />
                      ) : (
                        <pre className="rounded-xl bg-[var(--color-bg-surface)] p-4 font-[family-name:var(--font-mono)] text-[11px] leading-relaxed text-[var(--color-text-secondary)] whitespace-pre-wrap">
                          {agent.systemPrompt}
                        </pre>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </Section>

              {/* Delete section (edit mode, non-team-lead only) */}
              {editing && !isTeamLead && (
                <div className="mt-4 pt-4 border-t border-border-subtle">
                  {confirmDelete ? (
                    <div className="space-y-3">
                      <p className="text-sm text-text-primary">
                        Delete <strong>{agent.name}</strong>? This cannot be undone.
                      </p>
                      <div className="flex gap-2">
                        <button
                          onClick={handleDelete}
                          disabled={deleting}
                          className="rounded-lg bg-accent-energy px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                        >
                          {deleting ? "Deleting..." : "Yes, delete"}
                        </button>
                        <button
                          onClick={() => setConfirmDelete(false)}
                          className="rounded-lg border border-border-subtle px-4 py-2 text-sm text-text-secondary hover:text-text-primary transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmDelete(true)}
                      className="text-sm font-medium text-accent-energy hover:opacity-80 transition-opacity"
                    >
                      Delete this agent
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Panel Footer */}
            <div className="border-t border-[var(--color-border-subtle)] p-4">
              {editing ? (
                <div className="flex gap-2">
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="flex-1 rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {saving ? "Saving..." : "Save Changes"}
                  </button>
                  <button
                    onClick={() => { setEditing(false); setConfirmDelete(false); }}
                    className="rounded-lg border border-border-subtle px-4 py-2.5 text-sm text-text-secondary hover:text-text-primary transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <div className="text-[11px] text-[var(--color-text-secondary)]">
                    Level 1 · New Teammate
                  </div>
                  <button
                    onClick={enterEditMode}
                    className="text-[12px] font-medium transition-colors hover:opacity-80"
                    style={{ color }}
                  >
                    Edit Agent
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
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
    <div className="mb-6">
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
