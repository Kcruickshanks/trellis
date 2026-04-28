"use client";

import { useState } from "react";
import Markdown from "react-markdown";
import { toast } from "sonner";
import { usePanelStore, type ToolActivity, type SourceUrl } from "@/stores/panel-store";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";
import { remarkPlugins, markdownComponents } from "@/components/chat/markdown-config";
import { MemoryAppliedPassage } from "./memory/MemoryAppliedPassage";

/* ── Tool display config ──────────────────────────────────────────── */

const TOOL_INFO: Record<string, { icon: string; label: string }> = {
  exa_search: { icon: "🧬", label: "Deep Research" },
  web_search: { icon: "🔍", label: "Web Search" },
  web_fetch: { icon: "📄", label: "Pages Read" },
};

function getToolCounts(activities: ToolActivity[]): { icon: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const a of activities) {
    counts.set(a.toolName, (counts.get(a.toolName) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([name, count]) => {
    const info = TOOL_INFO[name] ?? { icon: "🔧", label: name };
    return { ...info, count };
  });
}

/* ── Helpers ───────────────────────────────────────────────────────── */

function urlHostname(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

/** Group source URLs by the tool that retrieved them */
function groupByTool(sources: SourceUrl[]): { toolName: string; icon: string; label: string; urls: SourceUrl[] }[] {
  const groups = new Map<string, SourceUrl[]>();
  for (const s of sources) {
    const key = s.toolName ?? "unknown";
    const arr = groups.get(key) ?? [];
    arr.push(s);
    groups.set(key, arr);
  }
  return Array.from(groups.entries()).map(([name, urls]) => {
    const info = TOOL_INFO[name] ?? { icon: "🔗", label: name };
    return { toolName: name, ...info, urls };
  });
}

/* ── Expandable tool group pill ────────────────────────────────────── */

function ToolGroupPill({
  icon,
  label,
  urls,
  allSourceUrls,
}: {
  icon: string;
  label: string;
  urls: SourceUrl[];
  allSourceUrls: SourceUrl[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-border-subtle bg-bg-surface text-left transition-colors hover:border-accent-soft/40"
        style={{ transitionDuration: "var(--duration-micro)" }}
      >
        <span className="text-sm">{icon}</span>
        <span className="text-[11px] font-medium text-text-primary flex-1">{label}</span>
        <span className="text-[10px] text-text-secondary/50 tabular-nums">{urls.length}</span>
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="none"
          className="text-text-secondary/40 shrink-0 transition-transform"
          style={{ transform: open ? "rotate(90deg)" : "rotate(0deg)", transitionDuration: "var(--duration-micro)" }}
        >
          <path d="M3 1.5L6.5 5L3 8.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && urls.length > 0 && (
        <div className="mt-1 ml-2 rounded-lg border border-border-subtle overflow-hidden divide-y divide-border-subtle">
          {urls.map((source, i) => (
            <a
              key={`${source.url}-${i}`}
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-1.5 hover:bg-accent-soft/5 transition-colors group"
              style={{ transitionDuration: "var(--duration-micro)" }}
              title={source.url}
            >
              {/* Numbered reference */}
              <span className="shrink-0 w-4 h-4 rounded-full bg-border-subtle/40 flex items-center justify-center text-[8px] font-medium text-text-secondary/50 group-hover:bg-accent-primary/10 group-hover:text-accent-primary transition-colors">
                {allSourceUrls.indexOf(source) + 1}
              </span>

              <div className="min-w-0 flex-1">
                {source.title ? (
                  <>
                    <span className="text-[11px] text-text-primary block truncate group-hover:text-accent-primary transition-colors">{source.title}</span>
                    <span className="text-[10px] text-text-secondary/40 block truncate">{urlHostname(source.url)}</span>
                  </>
                ) : (
                  <span className="text-[11px] text-text-primary block truncate group-hover:text-accent-primary transition-colors">{urlHostname(source.url)}</span>
                )}
              </div>

              <svg width="9" height="9" viewBox="0 0 10 10" fill="none" className="shrink-0 text-text-secondary/20 group-hover:text-accent-primary/50 transition-colors">
                <path d="M6 1H9V4M9 1L4.5 5.5M5 1H2C1.45 1 1 1.45 1 2V8C1 8.55 1.45 9 2 9H8C8.55 9 9 8.55 9 8V5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Sources section ──────────────────────────────────────────────── */

function SourcesSection({
  activities,
  isDone,
  sourceUrls,
}: {
  activities: ToolActivity[];
  isDone: boolean;
  sourceUrls: SourceUrl[];
}) {
  const toolCounts = getToolCounts(activities);
  const totalCalls = toolCounts.reduce((s, t) => s + t.count, 0);
  const toolGroups = groupByTool(sourceUrls);

  // Also include tool groups that have calls but no URLs yet
  const allToolNames = new Set([
    ...toolGroups.map((g) => g.toolName),
    ...toolCounts.map((t) => {
      // Reverse-map from label to tool name
      const entry = Object.entries(TOOL_INFO).find(([, v]) => v.label === t.label);
      return entry?.[0] ?? t.label;
    }),
  ]);

  if (totalCalls === 0 && sourceUrls.length === 0) return null;

  const callSummary = toolCounts.map((t) => `${t.count} ${t.label}`).join(", ");

  return (
    <div className="mt-5">
      {/* Section header */}
      <div className="flex items-center gap-2 mb-2 px-1">
        <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Sources
        </span>
        {!isDone && (
          <span className="text-[10px] text-text-secondary/40">gathering...</span>
        )}
      </div>

      {/* Summary line */}
      <p className="text-[10px] text-text-secondary/60 mb-2.5 px-1">
        {callSummary}
        {sourceUrls.length > 0 && ` · ${sourceUrls.length} source${sourceUrls.length !== 1 ? "s" : ""} retrieved`}
      </p>

      {/* Tool group pills — each independently expandable */}
      <div className="space-y-1.5">
        {toolGroups.map((group) => (
          <ToolGroupPill
            key={group.toolName}
            icon={group.icon}
            label={group.label}
            urls={group.urls}
            allSourceUrls={sourceUrls}
          />
        ))}

        {/* Tool groups with calls but no URLs yet */}
        {toolCounts
          .filter((t) => {
            const entry = Object.entries(TOOL_INFO).find(([, v]) => v.label === t.label);
            const name = entry?.[0] ?? t.label;
            return !toolGroups.some((g) => g.toolName === name);
          })
          .map((tool) => (
            <div
              key={tool.label}
              className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border-subtle bg-bg-surface"
            >
              <span className="text-sm">{tool.icon}</span>
              <span className="text-[11px] font-medium text-text-primary flex-1">{tool.label}</span>
              <span className="text-[10px] text-text-secondary/40">&times;{tool.count}</span>
            </div>
          ))}
      </div>
    </div>
  );
}

/* ── Toolbar ──────────────────────────────────────────────────────── */

function Toolbar({
  agentName,
  role,
  archetype,
  content,
  agentId,
}: {
  agentName: string;
  role: string;
  archetype?: string;
  content: string;
  agentId: string;
}) {
  const [briefExpanded, setBriefExpanded] = useState(false);
  const briefs = usePanelStore((s) => s.briefs);
  const taskStatuses = usePanelStore((s) => s.taskStatuses);
  const revisionInfo = usePanelStore((s) => s.revisionInfo);
  const activeRunId = usePanelStore((s) => s.activeRunId);

  const archetypeData = archetype ? ARCHETYPES[archetype] : null;
  const color = archetypeData?.color ?? "var(--color-accent-soft)";
  const emoji = archetypeData?.emoji ?? "✦";
  const brief = briefs.find((b) => b.agentId === agentId);
  const status = taskStatuses[agentId];
  const revision = activeRunId ? revisionInfo[activeRunId]?.[agentId] : undefined;

  const handleCopy = () => {
    navigator.clipboard.writeText(content).then(() => {
      toast.success("Copied to clipboard");
    });
  };

  const handleExport = () => {
    const blob = new Blob([content], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${agentName.toLowerCase().replace(/\s+/g, "-")}-output.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Downloaded as markdown");
  };

  return (
    <div className="border-b border-border-subtle bg-bg-elevated sticky top-0 z-10">
      {/* Main toolbar row */}
      <div className="flex items-center gap-2 px-4 py-2.5">
        <span className="text-base">{emoji}</span>
        <button
          onClick={() => setBriefExpanded((v) => !v)}
          className="flex items-center gap-1.5 cursor-pointer hover:opacity-80 transition-opacity"
          style={{ transitionDuration: "var(--duration-micro)" }}
          title={briefExpanded ? "Collapse task brief" : "Expand task brief"}
        >
          <span
            className="text-sm font-semibold text-text-primary truncate"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {agentName}
          </span>
          <svg
            width="10"
            height="10"
            viewBox="0 0 10 10"
            fill="none"
            className="text-text-secondary transition-transform"
            style={{
              transitionDuration: "var(--duration-micro)",
              transform: briefExpanded ? "rotate(180deg)" : "rotate(0deg)",
            }}
          >
            <path d="M2.5 3.75L5 6.25L7.5 3.75" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <span
          className="text-[10px] uppercase tracking-wider font-medium"
          style={{ color }}
        >
          {archetypeData?.name ?? role}
        </span>

        {/* Review status chip — visible without switching to Tasks tab */}
        {status === "reviewing" && (
          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
            style={{ backgroundColor: "rgba(212, 148, 58, 0.15)", color: "#D4943A" }}
          >
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full rounded-full opacity-60 animate-[task-pulse_2s_ease-in-out_infinite]" style={{ backgroundColor: "#D4943A" }} />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5" style={{ backgroundColor: "#D4943A" }} />
            </span>
            Reviewing
          </span>
        )}
        {status === "approved" && (
          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition-opacity"
            style={{
              backgroundColor: "rgba(27, 67, 50, 0.12)",
              color: "var(--color-accent-primary)",
              transitionDuration: "var(--duration-element)",
            }}
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M2 5L4 7L8 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Approved
          </span>
        )}

        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={handleCopy}
            disabled={!content}
            className="p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-surface transition-colors disabled:opacity-30"
            style={{ transitionDuration: "var(--duration-micro)" }}
            title="Copy markdown"
            aria-label="Copy output as markdown"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <rect x="4.5" y="4.5" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.2" />
              <path d="M9.5 4.5V3.5C9.5 2.95 9.05 2.5 8.5 2.5H3.5C2.95 2.5 2.5 2.95 2.5 3.5V8.5C2.5 9.05 2.95 9.5 3.5 9.5H4.5" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          </button>
          <button
            onClick={handleExport}
            disabled={!content}
            className="p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-surface transition-colors disabled:opacity-30"
            style={{ transitionDuration: "var(--duration-micro)" }}
            title="Export as .md file"
            aria-label="Export output as markdown file"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M7 2.5V9.5M7 9.5L4.5 7M7 9.5L9.5 7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M2.5 11.5H11.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* Expandable task brief — synced with task card data */}
      {briefExpanded && brief && (
        <div
          className="px-4 pb-3 text-xs space-y-1.5"
          style={{
            borderTop: "1px solid var(--color-border-subtle)",
            paddingTop: "10px",
            background: "var(--color-bg-surface)",
          }}
        >
          <p className="text-text-primary leading-relaxed">
            <span className="font-medium text-text-secondary">Task:</span> {brief.task}
          </p>
          {brief.focus && (
            <p className="text-text-secondary leading-relaxed">
              <span className="font-medium">Focus:</span> {brief.focus}
            </p>
          )}
          {status && (
            <p className="text-text-secondary">
              <span className="font-medium">Status:</span>{" "}
              <span style={{ color: status === "done" ? "var(--color-accent-primary)" : status === "running" ? "var(--color-accent-soft)" : undefined }}>
                {status}
              </span>
            </p>
          )}
          {revision && (
            <div
              className="rounded-lg px-2.5 py-2 mt-1"
              style={{
                background: "rgba(196, 93, 62, 0.08)",
                border: "1px solid rgba(196, 93, 62, 0.15)",
              }}
            >
              <div className="flex items-center gap-1.5 mb-0.5">
                <span style={{ color: "#C45D3E", fontSize: "10px" }}>✎</span>
                <span className="font-medium" style={{ color: "#C45D3E", fontSize: "11px" }}>
                  {revision.source === "team_lead" ? "Team lead revision" : "Your revision"}
                </span>
              </div>
              <p className="text-text-secondary leading-relaxed">
                {revision.feedback}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Empty state ──────────────────────────────────────────────────── */

function EmptySpecialistState() {
  return (
    <div className="flex-1 flex items-center justify-center px-6">
      <div className="text-center space-y-2.5">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" className="mx-auto text-text-secondary/30">
          <path d="M9 12H15M9 16H15M17 21H7C5.89543 21 5 20.1046 5 19V5C5 3.89543 5.89543 3 7 3H12.5858C12.851 3 13.1054 3.10536 13.2929 3.29289L18.7071 8.70711C18.8946 8.89464 19 9.149 19 9.41421V19C19 20.1046 18.1046 21 17 21Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <p className="text-sm text-text-secondary leading-relaxed">
          Select a specialist tab to view<br />their work output.
        </p>
      </div>
    </div>
  );
}

/* ── Main content component ───────────────────────────────────────── */

export function SpecialistTabContent() {
  const specialistTabs = usePanelStore((s) => s.specialistTabs);
  const activeSpecialistTab = usePanelStore((s) => s.activeSpecialistTab);
  const activeRunId = usePanelStore((s) => s.activeRunId);
  const runHistory = usePanelStore((s) => s.runHistory);

  // Composite (runId, agentId) lookup — multiple runs can coexist in
  // specialistTabs and we only want the active run's tab.
  const activeTab = specialistTabs.find(
    (t) => t.agentId === activeSpecialistTab && t.runId === activeRunId,
  );

  if (!activeTab) {
    return <EmptySpecialistState />;
  }

  const isRunning = activeTab.status === "running";
  const isDone = activeTab.status === "done";

  // Stage 3 WDK: if the active run ended in failure, render a banner above
  // the specialist content so the user knows why the tab looks incomplete +
  // can kick off a retry without leaving the workspace.
  const runSummary = runHistory.find((r) => r.id === activeRunId);
  const runFailed = runSummary?.status === "failed";

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <Toolbar
        agentName={activeTab.agentName}
        role={activeTab.role}
        archetype={activeTab.archetype}
        content={activeTab.content}
        agentId={activeTab.agentId}
      />

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {runFailed && runSummary && (
          <FailureBanner
            runId={runSummary.id}
            failureStep={runSummary.failureStep}
            failureReason={runSummary.failureReason}
          />
        )}
        {/* memory-surfaces-atmospheric: prose passage at TOP of body —
            order is "prompt was shaped (passage) → output streams →
            sources arrive". Renders only when memory_applied landed. */}
        <MemoryAppliedPassage
          runId={activeTab.runId}
          agentId={activeTab.agentId}
          agentName={activeTab.agentName}
        />
        {activeTab.content ? (
          <div className="prose prose-sm max-w-none text-text-primary streaming-content">
            <Markdown remarkPlugins={remarkPlugins} components={markdownComponents}>
              {activeTab.content}
            </Markdown>
            {isRunning && (
              <span className="inline-block w-[5px] h-[1.1em] ml-0.5 bg-accent-primary/60 animate-pulse rounded-sm align-text-bottom" />
            )}
          </div>
        ) : isRunning ? (
          <div className="flex items-center gap-2 text-sm text-text-secondary">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-accent-soft opacity-60 animate-[task-pulse_2s_ease-in-out_infinite]" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-accent-soft" />
            </span>
            Working...
          </div>
        ) : null}

        {/* Source transparency section */}
        <SourcesSection activities={activeTab.toolActivities} isDone={isDone} sourceUrls={activeTab.sourceUrls} />
      </div>
    </div>
  );
}

/**
 * Stage 3 WDK: failure banner shown on the workspace's active specialist tab
 * when the run is in status='failed'. Pairs with MessageBubble's inline retry
 * button — both surfaces let the user restart from the failed step without
 * leaving the page.
 */
function FailureBanner({
  runId,
  failureStep,
  failureReason,
}: {
  runId: string;
  failureStep?: string;
  failureReason?: string;
}) {
  const [retrying, setRetrying] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [error, setError] = useState(false);

  async function handleRetry() {
    setRetrying(true);
    try {
      const res = await fetch("/api/chat/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retryOfRunId: runId }),
      });
      if (!res.ok) {
        setError(true);
        setRetrying(false);
        return;
      }
      window.location.reload();
    } catch {
      setError(true);
      setRetrying(false);
    }
  }

  return (
    <div className="mb-4 rounded-lg border border-energy/40 bg-energy/10 px-4 py-3 space-y-2">
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <p className="text-sm font-medium text-text-primary">
            This task hit a snag
            {failureStep ? ` at the ${friendlyStepLabel(failureStep)} step` : ""}.
          </p>
          <p className="text-xs text-text-secondary mt-0.5">
            Retry just this step or start the whole task over.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={handleRetry}
          disabled={retrying}
          className="inline-flex items-center gap-2 rounded-md bg-accent-primary px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          {retrying ? "Retrying…" : "Retry from here"}
        </button>
        {failureReason && (
          <button
            onClick={() => setShowDetail((s) => !s)}
            className="text-xs text-text-secondary hover:text-text-primary underline"
          >
            {showDetail ? "Hide detail" : "What happened?"}
          </button>
        )}
      </div>
      {showDetail && failureReason && (
        <div className="rounded-md border border-border-subtle bg-bg-elevated/60 px-2 py-1.5 text-xs text-text-secondary whitespace-pre-wrap">
          {failureReason}
        </div>
      )}
      {error && (
        <p className="text-xs text-energy">Retry didn&apos;t start — try again in a moment.</p>
      )}
    </div>
  );
}

function friendlyStepLabel(step: string): string {
  if (step.includes("dispatchSpecialist")) return "specialist";
  if (step.includes("rerunSpecialist")) return "revision";
  if (step.includes("reviewOutputs")) return "review";
  if (step.includes("synthesize")) return "synthesis";
  if (step.includes("decideRoute")) return "planning";
  if (step.includes("loadRunContext")) return "setup";
  return "this";
}
