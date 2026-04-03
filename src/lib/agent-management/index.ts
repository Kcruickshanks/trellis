import Anthropic from "@anthropic-ai/sdk";
import type { Database } from "../db";
import type {
  Agent,
  InterviewSession,
  InterviewEvent,
  AgentManagementModule,
} from "./types";
import { buildInterviewSystemPrompt } from "./interview-prompt";
import { parseExtractions } from "./extraction";

const INTERVIEW_MODEL = "claude-sonnet-4-20250514";
const INTERVIEW_MAX_TOKENS = 2048;

export function createAgentManagementModule(db: Database): AgentManagementModule {
  const client = new Anthropic();

  // ── Interview Flow ──────────────────────────────────────────────

  async function startInterview(
    userId: string,
    teamId: string,
  ): Promise<{ sessionId: string }> {
    const { data, error } = await db
      .from("interview_sessions")
      .insert({
        user_id: userId,
        team_id: teamId,
        status: "active",
        conversation_history: [],
        extracted_data: {},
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

    return {
      id: data.id,
      userId: data.user_id,
      teamId: data.team_id,
      status: data.status,
      conversationHistory: data.conversation_history ?? [],
      extractedData: data.extracted_data ?? {},
      resultingAgentId: data.resulting_agent_id,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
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

    // Load team context for the meta-prompt
    const { data: teamAgents } = await db
      .from("agents")
      .select("name, role, archetype")
      .eq("team_id", session.teamId);

    // Load user context
    const { data: userData } = await db
      .from("users")
      .select("context")
      .eq("id", session.userId)
      .single();

    const userContext = (userData?.context as Record<string, unknown>) ?? {};

    // Find team lead name (first agent, or default)
    const teamLeadName = teamAgents?.[0]?.name ?? "Trellis";

    // Build the interview system prompt
    const systemPrompt = buildInterviewSystemPrompt({
      teamLeadName,
      existingAgents: (teamAgents ?? []).map((a) => ({
        name: a.name,
        role: a.role,
        archetype: a.archetype,
      })),
      userContext,
    });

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
    console.log("[interview] Extractions found:", extractions.map(e => e.field));
    console.log("[interview] Existing extracted data keys:", Object.keys(session.extractedData));

    // Process extractions
    const updatedExtractedData = { ...session.extractedData };
    const cardUpdate: Record<string, unknown> = {};

    for (const extraction of extractions) {
      if (extraction.field === "userContext") {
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
    console.log("[interview] Updated extracted data keys:", Object.keys(updatedExtractedData));
    console.log("[interview] Has systemPrompt?", !!updatedExtractedData.systemPrompt);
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

    const extracted = session.extractedData as Record<string, string>;

    // Validate required fields
    const name = extracted.name;
    const archetype = extracted.archetype;
    const systemPrompt = extracted.systemPrompt;

    if (!name || !archetype || !systemPrompt) {
      throw new Error(
        `Interview incomplete. Missing: ${[
          !name && "name",
          !archetype && "archetype",
          !systemPrompt && "systemPrompt",
        ].filter(Boolean).join(", ")}`,
      );
    }

    // Count existing agents for sort_order
    const { data: existingAgents } = await db
      .from("agents")
      .select("id")
      .eq("team_id", session.teamId);

    const sortOrder = existingAgents?.length ?? 0;

    // Insert the new agent
    const { data: agentRow, error } = await db
      .from("agents")
      .insert({
        team_id: session.teamId,
        name,
        role: extracted.archetype ? capitalizeFirst(extracted.archetype) : "Specialist",
        system_prompt: systemPrompt,
        model: INTERVIEW_MODEL,
        sort_order: sortOrder,
        archetype,
        avatar_emoji: extracted.avatarEmoji ?? null,
        personality_summary: extracted.personalitySummary ?? null,
        domain: extracted.domain ?? null,
        interview_origin: "interview",
      })
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, interview_origin, parent_agent_id, created_at, updated_at")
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
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, interview_origin, parent_agent_id, created_at, updated_at")
      .eq("id", agentId)
      .single();

    if (error || !data) return null;
    return mapAgentRow(data);
  }

  async function updateAgent(
    agentId: string,
    fields: Partial<Pick<Agent, "name" | "role" | "systemPrompt" | "archetype" | "avatarEmoji" | "personalitySummary" | "domain">>,
  ): Promise<Agent> {
    const dbFields: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (fields.name !== undefined) dbFields.name = fields.name;
    if (fields.role !== undefined) dbFields.role = fields.role;
    if (fields.systemPrompt !== undefined) dbFields.system_prompt = fields.systemPrompt;
    if (fields.archetype !== undefined) dbFields.archetype = fields.archetype;
    if (fields.avatarEmoji !== undefined) dbFields.avatar_emoji = fields.avatarEmoji;
    if (fields.personalitySummary !== undefined) dbFields.personality_summary = fields.personalitySummary;
    if (fields.domain !== undefined) dbFields.domain = fields.domain;

    const { data, error } = await db
      .from("agents")
      .update(dbFields)
      .eq("id", agentId)
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, interview_origin, parent_agent_id, created_at, updated_at")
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
  };
}

function capitalizeFirst(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
