"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";
import type { AgentTemplate } from "@/lib/shared-types/team";

/**
 * AgentDetailPanel — full-screen modal for editing an agent.
 *
 * The /team page renders read-mode inline via AgentDetailInline; this
 * component is mounted only when the user clicks "Edit." The legacy
 * slide-in read shelf was retired with the shared /memory surface
 * (memory-shared-surface, 2026-04-29) — read-mode UI lives entirely on
 * the inline pane now.
 */
interface AgentDetailPanelProps {
  agent: AgentTemplate | null;
  onClose: () => void;
  onAgentUpdated?: () => void;
  onAgentDeleted?: () => void;
}

export function AgentDetailPanel({ agent, onClose, onAgentUpdated, onAgentDeleted }: AgentDetailPanelProps) {
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("");
  const [editDomain, setEditDomain] = useState("");
  const [editPersonality, setEditPersonality] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [editSteps, setEditSteps] = useState("");
  const [editGotchas, setEditGotchas] = useState("");
  const [editTriggers, setEditTriggers] = useState("");
  const [editInputExamples, setEditInputExamples] = useState("");

  useEffect(() => {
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
    setConfirmDelete(false);
  }, [agent?.id]);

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
      onClose();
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

  if (!agent) return null;

  const archetype = agent.archetype ? ARCHETYPES[agent.archetype] : null;
  const color = archetype?.color ?? "#A3B18A";
  const emoji = agent.avatarEmoji ?? archetype?.emoji ?? "✦";
  const isTeamLead = agent.isTeamLead ?? false;

  return (
    <AgentEditor
      agent={agent}
      color={color}
      emoji={emoji}
      archetype={archetype}
      isTeamLead={isTeamLead}
      editName={editName} setEditName={setEditName}
      editRole={editRole} setEditRole={setEditRole}
      editDomain={editDomain} setEditDomain={setEditDomain}
      editPersonality={editPersonality} setEditPersonality={setEditPersonality}
      editPrompt={editPrompt} setEditPrompt={setEditPrompt}
      editSteps={editSteps} setEditSteps={setEditSteps}
      editGotchas={editGotchas} setEditGotchas={setEditGotchas}
      editTriggers={editTriggers} setEditTriggers={setEditTriggers}
      editInputExamples={editInputExamples} setEditInputExamples={setEditInputExamples}
      saving={saving}
      confirmDelete={confirmDelete} setConfirmDelete={setConfirmDelete}
      deleting={deleting}
      onSave={handleSave}
      onDelete={handleDelete}
      onCancel={onClose}
    />
  );
}

/* ────────────────────────────────────────────────────────────────────────────
 * Agent Editor — full-screen modal overlay with spacious two-column layout
 * ──────────────────────────────────────────────────────────────────────────── */

interface ArchetypeDef { name: string; color: string; emoji: string; workPattern: string }

interface AgentEditorProps {
  agent: AgentTemplate;
  color: string;
  emoji: string;
  archetype: ArchetypeDef | null;
  isTeamLead: boolean;
  editName: string; setEditName: (v: string) => void;
  editRole: string; setEditRole: (v: string) => void;
  editDomain: string; setEditDomain: (v: string) => void;
  editPersonality: string; setEditPersonality: (v: string) => void;
  editPrompt: string; setEditPrompt: (v: string) => void;
  editSteps: string; setEditSteps: (v: string) => void;
  editGotchas: string; setEditGotchas: (v: string) => void;
  editTriggers: string; setEditTriggers: (v: string) => void;
  editInputExamples: string; setEditInputExamples: (v: string) => void;
  saving: boolean;
  confirmDelete: boolean; setConfirmDelete: (v: boolean) => void;
  deleting: boolean;
  onSave: () => void;
  onDelete: () => void;
  onCancel: () => void;
}

function AgentEditor({
  agent, color, emoji, archetype, isTeamLead,
  editName, setEditName, editRole, setEditRole,
  editDomain, setEditDomain, editPersonality, setEditPersonality,
  editPrompt, setEditPrompt, editSteps, setEditSteps,
  editGotchas, setEditGotchas, editTriggers, setEditTriggers,
  editInputExamples, setEditInputExamples,
  saving, confirmDelete, setConfirmDelete, deleting,
  onSave, onDelete, onCancel,
}: AgentEditorProps) {
  return (
    <>
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[3px]"
        onClick={onCancel}
      />

      {/* Editor modal */}
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1.0] }}
        className="fixed inset-4 z-50 mx-auto flex max-w-[900px] flex-col overflow-hidden rounded-2xl bg-bg-primary shadow-2xl"
        style={{ boxShadow: `0 24px 80px rgba(0,0,0,0.12), 0 0 0 1px ${color}20` }}
      >
        {/* Header bar */}
        <div className="flex items-center justify-between border-b border-border-subtle px-8 py-5">
          <div className="flex items-center gap-4">
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center"
              style={{ backgroundColor: color }}
            >
              <span className="text-2xl">{emoji}</span>
            </div>
            <div>
              <div className="font-[family-name:var(--font-display)] text-lg font-bold text-text-primary">
                Editing {agent.name}
              </div>
              {archetype && (
                <div className="text-[11px] text-text-secondary mt-0.5">
                  {archetype.name} · {agent.role}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onCancel}
              className="rounded-lg border border-border-subtle px-4 py-2 text-sm text-text-secondary hover:text-text-primary transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={onSave}
              disabled={saving}
              className="rounded-lg px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{ backgroundColor: color }}
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-8 py-6">
          {/* Identity section — two columns */}
          <SectionHeading label="Identity" color={color} />
          <div className="grid grid-cols-2 gap-4 mb-8">
            <FieldGroup label="Name">
              <input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="editor-input"
                placeholder="Agent name"
              />
            </FieldGroup>
            <FieldGroup label="Role">
              <input
                value={editRole}
                onChange={(e) => setEditRole(e.target.value)}
                className="editor-input"
                placeholder="e.g., Research Specialist"
              />
            </FieldGroup>
            <FieldGroup label="Domain">
              <input
                value={editDomain}
                onChange={(e) => setEditDomain(e.target.value)}
                className="editor-input"
                placeholder="e.g., healthcare, marketing, finance"
              />
            </FieldGroup>
            <FieldGroup label="Trigger Phrases">
              <input
                value={editTriggers}
                onChange={(e) => setEditTriggers(e.target.value)}
                className="editor-input"
                placeholder="research, investigate, look into (comma-separated)"
              />
            </FieldGroup>
            <div className="col-span-2">
              <FieldGroup label="Personality">
                <textarea
                  value={editPersonality}
                  onChange={(e) => setEditPersonality(e.target.value)}
                  rows={2}
                  className="editor-input resize-none"
                  placeholder="How this agent communicates — tone, style, approach"
                />
              </FieldGroup>
            </div>
          </div>

          {/* Behavior section — two columns for steps and gotchas */}
          <SectionHeading label="Behavior" color={color} />
          <div className="grid grid-cols-2 gap-4 mb-8">
            <FieldGroup label="Work Process" hint="Step-by-step methodology">
              <textarea
                value={editSteps}
                onChange={(e) => setEditSteps(e.target.value)}
                rows={6}
                className="editor-input resize-y font-[family-name:var(--font-mono)] text-[12px]"
                placeholder={"1. Understand the request\n2. Research with web search\n3. Synthesize findings\n4. Present with sources"}
              />
            </FieldGroup>
            <FieldGroup label="Gotchas" hint="Things to avoid">
              <textarea
                value={editGotchas}
                onChange={(e) => setEditGotchas(e.target.value)}
                rows={6}
                className="editor-input resize-y"
                placeholder="Don't make claims without sources. Avoid medical advice. Always cite where information came from."
              />
            </FieldGroup>
            <div className="col-span-2">
              <FieldGroup label="Example Requests" hint="One per line — what kind of messages trigger this agent">
                <textarea
                  value={editInputExamples}
                  onChange={(e) => setEditInputExamples(e.target.value)}
                  rows={3}
                  className="editor-input resize-y font-[family-name:var(--font-mono)] text-[12px]"
                  placeholder={"Research the side effects of medication X\nWhat are people saying about product Y?\nFind me recent studies on topic Z"}
                />
              </FieldGroup>
            </div>
          </div>

          {/* System Prompt — full width, large textarea */}
          <SectionHeading label="System Prompt" color={color} />
          <p className="text-[12px] text-text-secondary mb-3">
            The full instruction set for this agent. Edit with care — this controls how the agent thinks and responds.
          </p>
          <textarea
            value={editPrompt}
            onChange={(e) => setEditPrompt(e.target.value)}
            rows={16}
            className="editor-input resize-y font-[family-name:var(--font-mono)] text-[12px] leading-relaxed mb-8"
          />

          {/* Danger zone */}
          {!isTeamLead && (
            <div className="border-t border-border-subtle pt-6 mb-4">
              <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-accent-energy mb-3">
                Danger Zone
              </div>
              {confirmDelete ? (
                <div className="flex items-center gap-3">
                  <p className="text-sm text-text-primary">
                    Delete <strong>{agent.name}</strong>? This cannot be undone.
                  </p>
                  <button
                    onClick={onDelete}
                    disabled={deleting}
                    className="shrink-0 rounded-lg bg-accent-energy px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {deleting ? "Deleting..." : "Yes, delete"}
                  </button>
                  <button
                    onClick={() => setConfirmDelete(false)}
                    className="shrink-0 text-sm text-text-secondary hover:text-text-primary transition-colors"
                  >
                    Cancel
                  </button>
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
      </motion.div>
    </>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
 * Shared sub-components
 * ──────────────────────────────────────────────────────────────────────────── */

function SectionHeading({ label, color }: { label: string; color: string }) {
  return (
    <div className="flex items-center gap-3 mb-4">
      <div className="w-1 h-5 rounded-full" style={{ backgroundColor: color }} />
      <h3 className="font-[family-name:var(--font-display)] text-base font-semibold text-text-primary">
        {label}
      </h3>
    </div>
  );
}

function FieldGroup({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[12px] font-medium text-text-primary mb-1.5">
        {label}
        {hint && <span className="font-normal text-text-secondary ml-1.5">— {hint}</span>}
      </label>
      {children}
    </div>
  );
}
