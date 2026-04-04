import Anthropic from "@anthropic-ai/sdk";
import type { Database } from "../db";
import type {
  Agent,
  InterviewSession,
  InterviewEvent,
  AgentManagementModule,
} from "./types";
import { buildInterviewSystemPrompt, buildTeamLeadInterviewPrompt } from "./interview-prompt";
import { parseExtractions, validateAgentStructure } from "./extraction";
import type { AgentStructure } from "./extraction";

const INTERVIEW_MODEL = "claude-sonnet-4-20250514";
const INTERVIEW_MAX_TOKENS = 2048;

export function createAgentManagementModule(db: Database): AgentManagementModule {
  const client = new Anthropic();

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
      systemPrompt = buildTeamLeadInterviewPrompt();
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
      });
    }

    // Add user message to history
    const history = [
      ...session.conversationHistory,
      { role: "user" as const, content: message },
    ];

    // Stream the LLM response
    const stream = client.messages.stream({
      model: INTERVIEW_MODEL,
      max_tokens: INTERVIEW_MAX_TOKENS,
      system: systemPrompt,
      messages: history.map((m) => ({ role: m.role, content: m.content })),
    });

    let fullResponse = "";

    for await (const event of stream) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        const chunk = event.delta.text;
        fullResponse += chunk;

        // Check for complete extraction markers in the accumulated text
        // We yield text as-is during streaming — extraction happens on the full response
        yield { type: "text", content: chunk };
      }
    }

    // Parse extractions from the full response
    const { text: cleanText, extractions } = parseExtractions(fullResponse);

    // Process extractions
    const updatedExtractedData = { ...session.extractedData };
    const cardUpdate: Record<string, unknown> = {};

    for (const extraction of extractions) {
      if (extraction.field === "contextSection") {
        // PCP section update from team lead interview — yield event so API route can call contextProfile
        const sectionData = extraction.value as { section: string; content: string };
        if (typeof sectionData?.section === "string" && typeof sectionData.content === "string") {
          yield {
            type: "context_section_update",
            section: sectionData.section,
            content: sectionData.content,
          };
        }
      } else if (extraction.field === "userContext") {
        const ctx = extraction.value as { key: string; detail: string };
        yield { type: "user_context", key: ctx.key, value: ctx.detail };
        // Merge into user context
        const mergedContext = { ...userContext, [ctx.key]: ctx.detail };
        await db
          .from("users")
          .update({ context: mergedContext })
          .eq("id", session.userId);
      } else if (extraction.field === "phase") {
        yield { type: "phase_change", phase: extraction.value as string };
      } else if (extraction.field === "systemPrompt") {
        updatedExtractedData.systemPrompt = extraction.value;
      } else if (extraction.field === "agentStructure") {
        const structure = validateAgentStructure(extraction.value);
        if (structure) {
          updatedExtractedData.agentStructure = structure;
          yield { type: "extraction", field: "agentStructure", value: structure };
        }
      } else {
        updatedExtractedData[extraction.field] = extraction.value;
        cardUpdate[extraction.field] = extraction.value;
        yield { type: "extraction", field: extraction.field, value: extraction.value };
      }
    }

    // Emit card update if any fields changed
    if (Object.keys(cardUpdate).length > 0) {
      yield { type: "card_update", data: cardUpdate };
    }

    // Send clean text (markers stripped) so frontend can replace the raw streamed content
    if (cleanText !== fullResponse) {
      yield { type: "text_complete", content: cleanText.trim() };
    }

    // Update session with new history and extracted data
    const updatedHistory = [
      ...history,
      { role: "assistant" as const, content: cleanText },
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
    const archetype = extracted.archetype as string | undefined;
    const systemPrompt = extracted.systemPrompt as string | undefined;

    if (!name || !archetype || !systemPrompt) {
      throw new Error(
        `Interview incomplete. Missing: ${[
          !name && "name",
          !archetype && "archetype",
          !systemPrompt && "systemPrompt",
        ].filter(Boolean).join(", ")}`,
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
        // Structured fields from Phase 6b
        trigger_phrases: agentStructure?.triggerPhrases ?? [],
        context_requirements: agentStructure?.contextRequirements ?? [],
        steps: agentStructure?.steps ?? '',
        output_example: agentStructure?.outputExample ?? '',
        input_examples: agentStructure?.inputExamples ?? [],
        gotchas: agentStructure?.gotchas ?? '',
      })
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, trigger_phrases, context_requirements, steps, output_example, input_examples, gotchas, is_team_lead, interview_origin, parent_agent_id, created_at, updated_at")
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
    await db
      .from("interview_sessions")
      .update({
        status: "abandoned",
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);
  }

  // ── Agent CRUD ──────────────────────────────────────────────────

  async function getAgent(agentId: string): Promise<Agent | null> {
    const { data, error } = await db
      .from("agents")
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, trigger_phrases, context_requirements, steps, output_example, input_examples, gotchas, is_team_lead, interview_origin, parent_agent_id, created_at, updated_at")
      .eq("id", agentId)
      .single();

    if (error || !data) return null;
    return mapAgentRow(data);
  }

  async function updateAgent(
    agentId: string,
    fields: Partial<Pick<Agent, "name" | "role" | "systemPrompt" | "archetype" | "avatarEmoji" | "personalitySummary" | "domain" | "triggerPhrases" | "contextRequirements" | "steps" | "outputExample" | "inputExamples" | "gotchas" | "isTeamLead">>,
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

    const { data, error } = await db
      .from("agents")
      .update(dbFields)
      .eq("id", agentId)
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, trigger_phrases, context_requirements, steps, output_example, input_examples, gotchas, is_team_lead, interview_origin, parent_agent_id, created_at, updated_at")
      .single();

    if (error || !data) throw new Error(`Failed to update agent: ${error?.message}`);
    return mapAgentRow(data);
  }

  async function deleteAgent(agentId: string): Promise<void> {
    await db.from("agents").delete().eq("id", agentId);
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
  };
}

function capitalizeFirst(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
