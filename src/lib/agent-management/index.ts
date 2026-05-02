import type { Database } from "../db";
import type { AgentExecutionModule, Tool } from "../agent-execution/types";
import type {
  Agent,
  InterviewSession,
  InterviewEvent,
  AgentManagementModule,
} from "./types";
import { buildInterviewSystemPrompt, buildTeamLeadInterviewPrompt } from "./interview-prompt";
import { validateAgentStructure } from "./extraction";
import type { AgentStructure } from "./extraction";
import { ARCHETYPES } from "./archetypes";

const INTERVIEW_MODEL = "claude-sonnet-4-20250514";
const INTERVIEW_MAX_TOKENS = 2048;

/** Tool that replaces [EXTRACT] markers — API guarantees valid JSON */
const EXTRACT_TOOL: Tool = {
  name: "extract_data",
  description: "Extract structured data during the interview. Call this tool multiple times as you identify fields — you can call it alongside your conversational text.",
  input_schema: {
    type: "object",
    properties: {
      field: {
        type: "string",
        enum: ["name", "archetype", "avatarEmoji", "personalitySummary", "domain",
               "systemPrompt", "agentStructure", "contextSection", "userContext", "phase",
               "taskFamily", "userName", "executionPreference"],
        description: "The type of data being extracted.",
      },
      value: {
        description: "The extracted value. String for simple fields. Object for contextSection ({section, content}), userContext ({key, detail}), and agentStructure. For executionPreference, value MUST be the string 'auto' or 'interactive'.",
      },
    },
    required: ["field", "value"],
  },
};

export function createAgentManagementModule(db: Database, agentExecution: AgentExecutionModule): AgentManagementModule {

  // ── Interview Flow ──────────────────────────────────────────────

  async function startInterview(
    userId: string,
    teamId: string,
    sessionType: "agent" | "team_lead" = "agent",
  ): Promise<{ sessionId: string }> {
    const { data, error } = await db
      .from("interview_sessions")
      .insert({
        user_id: userId,
        team_id: teamId,
        status: "active",
        conversation_history: [],
        // Store sessionType inside extracted_data to avoid a schema migration
        extracted_data: { sessionType },
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new Error(`Failed to create interview session: ${error?.message}`);
    }

    return { sessionId: data.id };
  }

  async function getInterviewSession(
    sessionId: string,
  ): Promise<InterviewSession | null> {
    const { data, error } = await db
      .from("interview_sessions")
      .select("id, user_id, team_id, status, conversation_history, extracted_data, resulting_agent_id, created_at, updated_at")
      .eq("id", sessionId)
      .single();

    if (error || !data) return null;

    const extractedData = (data.extracted_data ?? {}) as Record<string, unknown>;
    const sessionType = extractedData.sessionType === "team_lead" ? "team_lead" : "agent";

    return {
      id: data.id,
      userId: data.user_id,
      teamId: data.team_id,
      status: data.status,
      conversationHistory: data.conversation_history ?? [],
      extractedData,
      resultingAgentId: data.resulting_agent_id,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
      sessionType,
    };
  }

  async function* sendInterviewMessage(
    sessionId: string,
    message: string,
    options?: {
      /** PCP sections fetched in the API route (Layer 2 isolation) */
      pcpSections?: Array<{ sectionKey: string; content: string }>;
      /** User's display name from users.display_name — threaded into the voice block */
      displayName?: string | null;
    },
  ): AsyncIterable<InterviewEvent> {
    const session = await getInterviewSession(sessionId);
    if (!session) {
      yield { type: "error", content: "Interview session not found" };
      return;
    }
    if (session.status !== "active") {
      yield { type: "error", content: "Interview session is not active" };
      return;
    }

    // Build the correct system prompt based on session type.
    // For regular agent interviews, also load team/user context for the meta-prompt.
    let systemPrompt: string;
    let userContext: Record<string, unknown> = {};

    if (session.sessionType === "team_lead") {
      systemPrompt = buildTeamLeadInterviewPrompt(options?.displayName);
    } else {
      // Load team context for the regular agent creation meta-prompt
      const { data: teamAgents } = await db
        .from("agents")
        .select("name, role, archetype, is_team_lead")
        .eq("team_id", session.teamId);

      // Load user context
      const { data: userData } = await db
        .from("users")
        .select("context")
        .eq("id", session.userId)
        .single();

      userContext = (userData?.context as Record<string, unknown>) ?? {};

      // Find team lead name by is_team_lead flag, not position
      const teamLeadAgent = teamAgents?.find((a) => a.is_team_lead);
      const teamLeadName = teamLeadAgent?.name ?? "Trellis";

      systemPrompt = buildInterviewSystemPrompt({
        teamLeadName,
        existingAgents: (teamAgents ?? []).map((a) => ({
          name: a.name,
          role: a.role,
          archetype: a.archetype,
        })),
        userContext,
        pcpSections: options?.pcpSections,
        displayName: options?.displayName,
      });
    }

    // Add user message to history
    const history = [
      ...session.conversationHistory,
      { role: "user" as const, content: message },
    ];

    // Stream the LLM response via agentExecution (the only module touching the SDK).
    // Chunk 0.5: interview path keeps a single static block — interview prompts
    // are per-agent and the interview client is intentionally separate from
    // the orchestrator's cache split. Wrap the legacy string as a one-block
    // SystemBlocks (whole prompt cached, suffix empty).
    const stream = agentExecution.streamAgent(
      {
        systemBlocks: { staticPrefix: systemPrompt, variableSuffix: "" },
        model: INTERVIEW_MODEL,
        maxTokens: INTERVIEW_MAX_TOKENS,
        tools: [EXTRACT_TOOL],
      },
      history.map((m) => ({ role: m.role, content: m.content })),
    );

    let fullText = "";
    const updatedExtractedData = { ...session.extractedData };
    const cardUpdate: Record<string, unknown> = {};

    for await (const chunk of stream) {
      if (chunk.type === "text") {
        // Stream text to frontend — clean (no markers since extractions are tool calls)
        fullText += chunk.content;
        yield { type: "text", content: chunk.content };
      } else if (chunk.type === "tool_call" && chunk.name === "extract_data") {
        // Process tool call extraction — guaranteed valid JSON from the API
        const { field, value } = chunk.input as { field: string; value: unknown };

        if (field === "contextSection") {
          const sectionData = value as { section: string; content: string };
          if (typeof sectionData?.section === "string" && typeof sectionData.content === "string") {
            yield {
              type: "context_section_update",
              section: sectionData.section,
              content: sectionData.content,
            };
          }
        } else if (field === "userContext") {
          const ctx = value as { key: string; detail: string };
          yield { type: "user_context", key: ctx.key, value: ctx.detail };
          const mergedContext = { ...userContext, [ctx.key]: ctx.detail };
          await db
            .from("users")
            .update({ context: mergedContext })
            .eq("id", session.userId);
        } else if (field === "userName") {
          // Save user's display name to the users table
          const displayName = typeof value === "string" ? value.trim() : "";
          if (displayName) {
            await db
              .from("users")
              .update({ display_name: displayName })
              .eq("id", session.userId);
            yield { type: "extraction", field: "userName", value: displayName };
          }
        } else if (field === "phase") {
          yield { type: "phase_change", phase: value as string };
        } else if (field === "systemPrompt") {
          updatedExtractedData.systemPrompt = value;
        } else if (field === "agentStructure") {
          const structure = validateAgentStructure(value);
          if (structure) {
            updatedExtractedData.agentStructure = structure;
            yield { type: "extraction", field: "agentStructure", value: structure };
          }
        } else if (field === "taskFamily") {
          updatedExtractedData.taskFamily = value;
          yield { type: "extraction", field: "taskFamily", value };
        } else if (field === "executionPreference") {
          // Sprint exec-mode-ux: validate against the enum at the module
          // boundary. Sonnet's tool schema instructs auto|interactive but
          // doesn't enforce — same pattern as archetype lowercase normalization.
          const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
          if (raw === "auto" || raw === "interactive") {
            updatedExtractedData.executionPreference = raw;
            yield { type: "user_preference_update", key: "executionPreference", value: raw };
          } else {
            console.warn(
              `[interview] ignored invalid executionPreference: "${String(value)}" (expected "auto" or "interactive")`,
            );
          }
        } else {
          updatedExtractedData[field] = value;
          cardUpdate[field] = value;
          yield { type: "extraction", field, value };
        }
      }
      // usage chunks are silently consumed — no action needed here
    }

    // Emit card update if any fields changed
    if (Object.keys(cardUpdate).length > 0) {
      yield { type: "card_update", data: cardUpdate };
    }

    // Update session with new history and extracted data
    const updatedHistory = [
      ...history,
      { role: "assistant" as const, content: fullText },
    ];

    await db
      .from("interview_sessions")
      .update({
        conversation_history: updatedHistory,
        extracted_data: updatedExtractedData,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    // Auto-finalize when the system prompt has been extracted
    if (updatedExtractedData.systemPrompt) {
      try {
        const { agent } = await finalizeInterview(sessionId);
        yield { type: "finalized", agent };
      } catch (err) {
        // Missing required fields (name/archetype) — interview continues
        console.warn("Auto-finalize skipped:", err instanceof Error ? err.message : err);
      }
    }

    yield { type: "done" };
  }

  async function finalizeInterview(
    sessionId: string,
  ): Promise<{ agent: Agent }> {
    const session = await getInterviewSession(sessionId);
    if (!session) throw new Error("Interview session not found");
    if (session.status !== "active") throw new Error("Interview session is not active");

    const extracted = session.extractedData as Record<string, unknown>;

    // Validate required fields
    const name = extracted.name as string | undefined;
    const rawArchetype = extracted.archetype as string | undefined;
    const systemPrompt = extracted.systemPrompt as string | undefined;

    if (!name || !rawArchetype || !systemPrompt) {
      throw new Error(
        `Interview incomplete. Missing: ${[
          !name && "name",
          !rawArchetype && "archetype",
          !systemPrompt && "systemPrompt",
        ].filter(Boolean).join(", ")}`,
      );
    }

    // Normalize archetype to lowercase and validate against the canonical enum.
    // Sonnet's extract_data tool is instructed to use lowercase IDs (see
    // interview-prompt.ts), but the tool schema doesn't enforce it — if Sonnet
    // ever emits "Writer" or "RESEARCHER", downstream archetype-keyed features
    // (gap match, memory-type selector, tool resolution, pipeline detection)
    // silently fall back to defaults. Fail loudly at the write boundary instead.
    const archetype = rawArchetype.trim().toLowerCase();
    const allowedArchetypes = new Set(Object.keys(ARCHETYPES));
    if (!allowedArchetypes.has(archetype)) {
      throw new Error(
        `Interview produced invalid archetype: "${rawArchetype}" (normalized: "${archetype}"). Must be one of: ${Array.from(allowedArchetypes).join(", ")}`,
      );
    }

    const agentStructure = extracted.agentStructure as AgentStructure | undefined;

    // Count existing agents for sort_order
    const { data: existingAgents } = await db
      .from("agents")
      .select("id")
      .eq("team_id", session.teamId);

    const sortOrder = existingAgents?.length ?? 0;

    const isTeamLead = session.sessionType === "team_lead";

    // Insert the new agent
    const { data: agentRow, error } = await db
      .from("agents")
      .insert({
        team_id: session.teamId,
        name,
        role: isTeamLead ? "Team Lead" : (archetype ? capitalizeFirst(archetype) : "Specialist"),
        system_prompt: systemPrompt,
        model: INTERVIEW_MODEL,
        sort_order: sortOrder,
        archetype,
        avatar_emoji: (extracted.avatarEmoji as string) ?? null,
        personality_summary: (extracted.personalitySummary as string) ?? null,
        domain: (extracted.domain as string) ?? null,
        interview_origin: "interview",
        is_team_lead: isTeamLead,
        introduced: isTeamLead,
        // Structured fields from Phase 6b
        trigger_phrases: agentStructure?.triggerPhrases ?? [],
        context_requirements: agentStructure?.contextRequirements ?? [],
        steps: agentStructure?.steps ?? '',
        output_example: agentStructure?.outputExample ?? '',
        input_examples: agentStructure?.inputExamples ?? [],
        gotchas: agentStructure?.gotchas ?? '',
        // Task family (Phase 7b) — tool_config resolved at runtime by tools module
        task_family: (extracted.taskFamily as string) ?? null,
      })
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, trigger_phrases, context_requirements, steps, output_example, input_examples, gotchas, is_team_lead, interview_origin, parent_agent_id, task_family, tool_config, created_at, updated_at")
      .single();

    if (error || !agentRow) {
      throw new Error(`Failed to create agent: ${error?.message}`);
    }

    // Update session as completed
    await db
      .from("interview_sessions")
      .update({
        status: "completed",
        resulting_agent_id: agentRow.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    const agent = mapAgentRow(agentRow);
    return { agent };
  }

  async function abandonInterview(sessionId: string): Promise<void> {
    const { error } = await db
      .from("interview_sessions")
      .update({
        status: "abandoned",
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);
    if (error) throw new Error(`abandonInterview failed: ${error.message}`);
  }

  // ── Agent CRUD ──────────────────────────────────────────────────

  async function getAgent(agentId: string): Promise<Agent | null> {
    const { data, error } = await db
      .from("agents")
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, trigger_phrases, context_requirements, steps, output_example, input_examples, gotchas, is_team_lead, interview_origin, parent_agent_id, task_family, tool_config, created_at, updated_at")
      .eq("id", agentId)
      .single();

    if (error || !data) return null;
    return mapAgentRow(data);
  }

  async function updateAgent(
    agentId: string,
    fields: Partial<Pick<Agent, "name" | "role" | "systemPrompt" | "archetype" | "avatarEmoji" | "personalitySummary" | "domain" | "triggerPhrases" | "contextRequirements" | "steps" | "outputExample" | "inputExamples" | "gotchas" | "isTeamLead" | "taskFamily" | "toolConfig">>,
  ): Promise<Agent> {
    const dbFields: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (fields.name !== undefined) dbFields.name = fields.name;
    if (fields.role !== undefined) dbFields.role = fields.role;
    if (fields.systemPrompt !== undefined) dbFields.system_prompt = fields.systemPrompt;
    if (fields.archetype !== undefined) dbFields.archetype = fields.archetype;
    if (fields.avatarEmoji !== undefined) dbFields.avatar_emoji = fields.avatarEmoji;
    if (fields.personalitySummary !== undefined) dbFields.personality_summary = fields.personalitySummary;
    if (fields.domain !== undefined) dbFields.domain = fields.domain;
    if (fields.triggerPhrases !== undefined) dbFields.trigger_phrases = fields.triggerPhrases;
    if (fields.contextRequirements !== undefined) dbFields.context_requirements = fields.contextRequirements;
    if (fields.steps !== undefined) dbFields.steps = fields.steps;
    if (fields.outputExample !== undefined) dbFields.output_example = fields.outputExample;
    if (fields.inputExamples !== undefined) dbFields.input_examples = fields.inputExamples;
    if (fields.gotchas !== undefined) dbFields.gotchas = fields.gotchas;
    if (fields.isTeamLead !== undefined) dbFields.is_team_lead = fields.isTeamLead;
    if (fields.taskFamily !== undefined) dbFields.task_family = fields.taskFamily;
    if (fields.toolConfig !== undefined) dbFields.tool_config = fields.toolConfig;

    const { data, error } = await db
      .from("agents")
      .update(dbFields)
      .eq("id", agentId)
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, trigger_phrases, context_requirements, steps, output_example, input_examples, gotchas, is_team_lead, interview_origin, parent_agent_id, task_family, tool_config, created_at, updated_at")
      .single();

    if (error || !data) throw new Error(`Failed to update agent: ${error?.message}`);
    return mapAgentRow(data);
  }

  async function deleteAgent(agentId: string): Promise<void> {
    // Clear foreign key references before deleting
    await Promise.all([
      db.from("conversations").update({ last_agent_id: null }).eq("last_agent_id", agentId),
      db.from("messages").update({ agent_id: null }).eq("agent_id", agentId),
      db.from("interview_sessions").update({ resulting_agent_id: null }).eq("resulting_agent_id", agentId),
    ]);
    const { error } = await db.from("agents").delete().eq("id", agentId);
    if (error) throw new Error(`deleteAgent failed: ${error.message}`);
  }

  async function markAgentIntroduced(agentId: string): Promise<void> {
    const { error } = await db.from("agents").update({ introduced: true }).eq("id", agentId);
    if (error) throw new Error(`markAgentIntroduced failed: ${error.message}`);
  }

  return {
    startInterview,
    sendInterviewMessage,
    finalizeInterview,
    abandonInterview,
    getInterviewSession,
    getAgent,
    updateAgent,
    deleteAgent,
    markAgentIntroduced,
  };
}

// ── Helpers ──────────────────────────────────────────────────────

function mapAgentRow(row: Record<string, unknown>): Agent {
  return {
    id: row.id as string,
    teamId: row.team_id as string,
    name: row.name as string,
    role: row.role as string,
    systemPrompt: row.system_prompt as string,
    model: row.model as string,
    sortOrder: row.sort_order as number,
    archetype: (row.archetype as string) ?? null,
    avatarEmoji: (row.avatar_emoji as string) ?? null,
    personalitySummary: (row.personality_summary as string) ?? null,
    domain: (row.domain as string) ?? null,
    interviewOrigin: (row.interview_origin as string) ?? "template",
    parentAgentId: (row.parent_agent_id as string) ?? null,
    createdAt: new Date(row.created_at as string),
    updatedAt: new Date(row.updated_at as string),
    triggerPhrases: (row.trigger_phrases as string[]) ?? [],
    contextRequirements: (row.context_requirements as string[]) ?? [],
    steps: (row.steps as string) ?? '',
    outputExample: (row.output_example as string) ?? '',
    inputExamples: (row.input_examples as string[]) ?? [],
    gotchas: (row.gotchas as string) ?? '',
    isTeamLead: (row.is_team_lead as boolean) ?? false,
    taskFamily: (row.task_family as string) ?? null,
    toolConfig: row.tool_config ? (row.tool_config as Record<string, unknown>) : null,
  };
}

function capitalizeFirst(str: string): string {
  // Lowercase-first so inputs like "RESEARCHER" or "reseArcher" normalize to
  // "Researcher". Callers can then rely on title-case output regardless of
  // input case drift (e.g., if Sonnet's extraction ever varies).
  if (!str) return str;
  const lower = str.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
