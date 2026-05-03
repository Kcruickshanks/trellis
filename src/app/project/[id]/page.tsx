"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { notFound, useParams, useRouter } from "next/navigation";
import { SidebarLayout } from "@/components/sidebar/SidebarLayout";
import { ProjectHeader } from "@/components/project/ProjectHeader";
import { EmptyState } from "@/components/project/EmptyState";
import { QuickStart } from "@/components/project/QuickStart";
import { RecentActivity, type ActivityRow } from "@/components/project/RecentActivity";
import { TeamHere, type TeamHereAgent } from "@/components/project/TeamHere";
import {
  WhatCanMyTeamDoModal,
  type CapabilitiesAgent,
} from "@/components/project/WhatCanMyTeamDoModal";
import { useWorkspaceStore } from "@/stores/workspace-store";

interface ProjectFetch {
  project: {
    id: string;
    name: string;
    description: string | null;
  };
}

interface TeamFetch {
  team?: {
    agents?: Array<{
      id: string;
      name: string;
      role: string;
      archetype?: string;
      avatarEmoji?: string;
      domain?: string;
      personalitySummary?: string;
      isTeamLead?: boolean;
    }>;
  };
}

interface RecentActivityFetch {
  activity: ActivityRow[];
}

export default function ProjectPage() {
  return (
    <Suspense fallback={<ProjectPageFallback />}>
      <ProjectContent />
    </Suspense>
  );
}

function ProjectPageFallback() {
  return (
    <div className="flex h-screen items-center justify-center bg-bg-primary">
      <p className="font-[family-name:var(--font-display)] text-2xl font-semibold text-accent-primary animate-pulse">
        Trellis
      </p>
    </div>
  );
}

function ProjectContent() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const router = useRouter();
  const setActiveProject = useWorkspaceStore((s) => s.setActiveProject);

  const [project, setProject] = useState<ProjectFetch["project"] | null>(null);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [teamAgents, setTeamAgents] = useState<CapabilitiesAgent[]>([]);
  const [teamLeadName, setTeamLeadName] = useState<string | null>(null);
  const [showCapabilities, setShowCapabilities] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFoundFlag, setNotFoundFlag] = useState(false);
  const onboardingCheckedRef = useRef(false);

  // Fresh-signup safety: if the user lands here without a team lead, send them
  // through the onboarding interview. Mirrors /chat/page.tsx's pattern.
  useEffect(() => {
    if (onboardingCheckedRef.current) return;
    onboardingCheckedRef.current = true;
    fetch("/api/team/has-team-lead")
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { hasTeamLead?: boolean };
        if (data.hasTeamLead === false) {
          router.replace("/interview?type=team_lead");
        }
      })
      .catch(() => {
        // Non-fatal — page still renders; the user just doesn't get pre-routed.
      });
  }, [router]);

  // Three parallel fetches: project metadata, team roster (for team-lead name +
  // capabilities modal), and the recent-activity feed. All independent — kick
  // off in one Promise.all.
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    setLoading(true);

    Promise.all([
      fetch(`/api/projects/${projectId}`),
      fetch(`/api/projects/${projectId}/recent-activity`),
      fetch("/api/team"),
    ])
      .then(async ([projectRes, activityRes, teamRes]) => {
        if (cancelled) return;

        if (projectRes.status === 404) {
          setNotFoundFlag(true);
          return;
        }
        if (!projectRes.ok) {
          throw new Error(`Project fetch failed: HTTP ${projectRes.status}`);
        }

        const projectJson = (await projectRes.json()) as ProjectFetch;
        setProject(projectJson.project);
        setActiveProject(projectJson.project.id, projectJson.project.name);

        if (activityRes.ok) {
          const json = (await activityRes.json()) as RecentActivityFetch;
          if (!cancelled) setActivity(json.activity ?? []);
        }

        if (teamRes.ok) {
          const json = (await teamRes.json()) as TeamFetch;
          if (!cancelled) {
            const agents = json.team?.agents ?? [];
            setTeamAgents(agents);
            const lead = agents.find((a) => a.isTeamLead);
            setTeamLeadName(lead?.name ?? null);
          }
        }
      })
      .catch((err) => {
        console.warn(
          "[project.page] fetch failed:",
          err instanceof Error ? err.message : err,
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, setActiveProject]);

  useEffect(() => {
    if (notFoundFlag) {
      notFound();
    }
  }, [notFoundFlag]);

  const handleShowCapabilities = useCallback(() => {
    setShowCapabilities(true);
  }, []);
  const handleCloseCapabilities = useCallback(() => {
    setShowCapabilities(false);
  }, []);

  // When the inline brief editor saves, update local state so the homepage's
  // empty-state copy + header reflect the new brief without a full refetch.
  // The PATCH itself happens inside EditableProjectBrief.
  const handleDescriptionUpdated = useCallback(
    (newDescription: string | null) => {
      setProject((prev) => (prev ? { ...prev, description: newDescription } : prev));
    },
    [],
  );

  if (loading || !project) {
    return (
      <SidebarLayout>
        <div className="flex h-full items-center justify-center bg-bg-primary">
          <p className="font-[family-name:var(--font-display)] text-base text-accent-primary/70 animate-pulse">
            Loading project…
          </p>
        </div>
      </SidebarLayout>
    );
  }

  const isEmpty = activity.length === 0;
  // TeamHere only includes specialists (team lead is implicit — they're who
  // briefs the others). Keeps the strip focused on "who can do work for me."
  const specialistAgents: TeamHereAgent[] = teamAgents.filter((a) => !a.isTeamLead);

  return (
    <SidebarLayout>
      <div className="h-full flex flex-col bg-bg-primary overflow-y-auto">
        <ProjectHeader
          projectId={project.id}
          name={project.name}
          description={project.description}
          onDescriptionUpdated={handleDescriptionUpdated}
        />

        {isEmpty ? (
          <EmptyState
            teamLeadName={teamLeadName}
            description={project.description}
            onShowTeamCapabilities={handleShowCapabilities}
          />
        ) : (
          <>
            <QuickStart onShowTeamCapabilities={handleShowCapabilities} />
            <RecentActivity rows={activity} />
            <TeamHere agents={specialistAgents} />
            <div className="h-12" />
          </>
        )}

        <WhatCanMyTeamDoModal
          open={showCapabilities}
          agents={teamAgents}
          onClose={handleCloseCapabilities}
        />
      </div>
    </SidebarLayout>
  );
}
