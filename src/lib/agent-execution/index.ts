// src/lib/agent-execution/index.ts
import Anthropic from "@anthropic-ai/sdk";
import type {
  AgentConfig,
  ChatMessage,
  AgentResult,
  AgentExecutionModule,
  StreamChunk,
  SystemBlocks,
  ToolCall,
  Tool,
} from "./types";
import { isServerTool } from "./types";

type SdkToolChoice = Anthropic.ToolChoice;
type SdkMessageParam = Anthropic.MessageParam;

/**
 * Extract primary source URLs from a tool result string.
 * For structured results (Exa), extracts only the main **URL:** lines — not every
 * URL in content excerpts. For unstructured results, extracts all valid URLs.
 * Validates each URL with the URL constructor to reject garbage.
 */
function extractSourceUrls(text: string): { url: string; title?: string }[] {
  const seen = new Set<string>();
  const results: { url: string; title?: string }[] = [];

  function addUrl(url: string, title?: string) {
    const clean = url.replace(/[.,;:!?]+$/, "");
    if (seen.has(clean)) return;
    try {
      const parsed = new URL(clean);
      if (parsed.hostname.includes(".")) {
        seen.add(clean);
        results.push({ url: clean, title });
      }
    } catch { /* invalid URL — skip */ }
  }

  // First: extract structured Exa-style results (### Result N: Title\n**URL:** url)
  const exaRe = /### Result \d+:\s*(.+)\n\*\*URL:\*\*\s*(https?:\/\/\S+)/g;
  let hasStructured = false;
  for (const match of text.matchAll(exaRe)) {
    addUrl(match[2], match[1].trim());
    hasStructured = true;
  }
  if (hasStructured) return results;

  // Fallback: extract all valid URLs from unstructured text
  const urlRe = /https?:\/\/[^\s)>\]"'*{}]+/g;
  for (const match of text.matchAll(urlRe)) {
    addUrl(match[0]);
  }
  return results;
}
type SdkToolUnion = Anthropic.Messages.ToolUnion;

const DEFAULT_MODEL = "claude-sonnet-4-20250514";
const FALLBACK_MODEL = "claude-haiku-4-5-20251001";
const DEFAULT_MAX_TOKENS = 8192;
const MAX_TOOL_CONTINUATIONS = 10;
// Cap on Anthropic `pause_turn` continuations inside `executeAgent`. Parity
// with `streamAgent`'s `MAX_TOOL_CONTINUATIONS=10` — non-streaming callers
// were previously unbounded and would ride the 300s Vercel function timeout
// if Anthropic's server-tool pause state ever misbehaved. Throwing here
// converts a silent hang into a loud FatalError that `decideRoute` / the
// interview handler / `assembleTeamLeadDecision` can surface to the user.
// See modular-audit-findings.md § 2.1 AE-F5.
const MAX_PAUSE_TURN_CONTINUATIONS = 10;
const STREAM_RETRY_BASE_MS = 2000;
const MAX_STREAM_RETRIES = 2;

/**
 * Classify an error as transient — safe to retry with backoff and/or fall back
 * to a different model. Covers:
 *   - Anthropic overloaded (type=overloaded_error, HTTP 529, message matches)
 *   - Anthropic rate limits (HTTP 429, rate_limit_error) — Haiku has different
 *     limits than Sonnet so falling back is still useful
 *   - HTTP 5xx server errors (transient backend issues)
 *   - Network-level failures (connection reset, DNS, socket hang-up,
 *     "fetch failed" from undici, TCP-level aborted connections)
 *
 * Non-transient errors (400s other than 429, authentication, validation,
 * malformed requests, deliberate user cancels) should not retry — they'll
 * just fail again or re-bill the same cancelled request.
 *
 * Deliberate user cancel (APIUserAbortError from the Anthropic SDK, or a
 * native AbortError from fetch-based tools) short-circuits ahead of the
 * transient-error regex so cancel never triggers retry or fallback. The
 * network-level regex is narrowed from `aborted` to `ECONNABORTED|connection
 * aborted` so TCP-level aborts still retry but "Request was aborted" from
 * the SDK does not leak into the retry path.
 *
 * Exported for unit testing — see __tests__/is-transient-error.test.ts.
 */
export function isTransientError(err: unknown): boolean {
  // Deliberate user cancellation — MUST return false BEFORE the regex, or
  // the "aborted" TCP-level keyword would re-classify a cancel as transient
  // and trigger a billable retry on an already-cancelled request. See AE-F1
  // in modular-audit-findings.md § 2.1.
  if (err instanceof Anthropic.APIUserAbortError) return false;
  // Native fetch AbortError (Voyage via embedding, Exa race via tools/exa).
  // Matches DOMException name across Node/undici implementations.
  if (err instanceof Error && err.name === "AbortError") return false;

  const msg = err instanceof Error ? err.message : String(err);
  // Anthropic overloaded
  if (/overload/i.test(msg)) return true;
  if (msg.includes("529")) return true;
  // Rate limit — both Sonnet and Haiku have per-account limits, but they're
  // counted separately so fallback can unblock the request.
  if (/rate[\s_-]?limit/i.test(msg)) return true;
  if (msg.includes("429")) return true;
  // Generic 5xx server errors (500, 502, 503, 504, etc.)
  if (/\b5\d{2}\b/.test(msg)) return true;
  // Network / transport errors from undici / node:http. Narrowed from the
  // original `/aborted/i` (too broad — matched APIUserAbortError's "Request
  // was aborted" message) to TCP-level abort identifiers only.
  if (/ECONNRESET|ETIMEDOUT|ENETUNREACH|EAI_AGAIN|socket hang up|fetch failed|ECONNABORTED|connection aborted/i.test(msg)) return true;
  return false;
}

/**
 * Named error check for "user deliberately cancelled the run." Used by the
 * orchestrator's workflow body to skip the failure UI on cancel and instead
 * stamp `status='cancelled'`. Kept in this module so Anthropic SDK imports
 * stay contained — callers (workflow.ts) get a plain boolean.
 */
export function isUserAbortError(err: unknown): boolean {
  if (err instanceof Anthropic.APIUserAbortError) return true;
  if (err instanceof Error && err.name === "APIUserAbortError") return true;
  if (err instanceof Error && err.name === "AbortError") return true;
  return false;
}

/**
 * Prepare tools for the SDK. Both server tools and custom tools are included
 * in the ToolUnion type — cast through unknown to bridge our internal types.
 *
 * Chunk 0.5: when tools are present, attach `cache_control: ephemeral` to the
 * LAST tool definition only. Anthropic's cumulative-prefix caching caches every
 * tool definition up to (and including) the breakpoint, so one marker on the
 * last entry covers the whole tool schema. Tools are static per archetype
 * (the resolved tool list for a given archetype + toolConfig is deterministic
 * across dispatches), so this is essentially free caching of ~200-500 tokens.
 */
function prepareSdkTools(tools: Tool[]): SdkToolUnion[] {
  if (tools.length === 0) return [];
  return tools.map((t, i) => {
    const isLast = i === tools.length - 1;
    if (isLast) {
      // Spread + cache_control. Cast through unknown — `cache_control` is a
      // valid field on every Anthropic tool variant but our internal Tool
      // type doesn't model it (we let the SDK handle the union shape).
      return { ...(t as object), cache_control: { type: "ephemeral" } } as unknown as SdkToolUnion;
    }
    return t as unknown as SdkToolUnion;
  });
}

/**
 * Build the Anthropic `system` content array from the cache-aware SystemBlocks.
 *
 * - Always emits a first text block with `cache_control: ephemeral` carrying
 *   the static prefix. This is the cached portion.
 * - Emits a second text block (no cache_control) for the variable suffix
 *   only when it has content. Anthropic rejects empty text blocks, so we
 *   skip the second element when `variableSuffix === ""`.
 *
 * The prefix is byte-stable across dispatches (in shared-content scope),
 * so consecutive calls within the 5-minute cache TTL hit the cache and bill
 * at 0.1× input price. The suffix varies per request — temporal context,
 * project name, memory selections, PCP content, workspace block — and is
 * never cached.
 *
 * NOTE: typed as the inline literal Anthropic expects (a TextBlockParam-like
 * shape) so the SDK accepts it as the `system` parameter without any further
 * casting. Anthropic's type accepts `string | TextBlockParam[]` for system.
 */
function buildSystemContent(blocks: SystemBlocks): Array<{
  type: "text";
  text: string;
  cache_control?: { type: "ephemeral" };
}> {
  const parts: Array<{ type: "text"; text: string; cache_control?: { type: "ephemeral" } }> = [
    {
      type: "text",
      text: blocks.staticPrefix,
      cache_control: { type: "ephemeral" },
    },
  ];
  if (blocks.variableSuffix.length > 0) {
    parts.push({
      type: "text",
      text: blocks.variableSuffix,
    });
  }
  return parts;
}

/** Check if a tool name corresponds to a server tool in the config */
function isServerToolName(toolName: string, tools: Tool[]): boolean {
  return tools.some((t) => isServerTool(t) && t.name === toolName);
}

export function createAgentExecutionModule(): AgentExecutionModule {
  const client = new Anthropic();

  async function executeAgent(
    config: AgentConfig,
    messages: ChatMessage[],
  ): Promise<AgentResult> {
    const sdkTools = config.tools ? prepareSdkTools(config.tools) : undefined;

    const primaryModel = config.model ?? DEFAULT_MODEL;

    const makeParams = (msgs: SdkMessageParam[], modelOverride?: string) => ({
      model: modelOverride ?? primaryModel,
      max_tokens: config.maxTokens ?? DEFAULT_MAX_TOKENS,
      system: buildSystemContent(config.systemBlocks),
      messages: msgs,
      ...(sdkTools && { tools: sdkTools }),
      ...(config.toolChoice && { tool_choice: config.toolChoice as SdkToolChoice }),
    });

    let currentMessages: SdkMessageParam[] = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const reqOptions = config.signal ? { signal: config.signal } : undefined;

    let response: Anthropic.Message;
    try {
      response = await client.messages.create(makeParams(currentMessages), reqOptions);
    } catch (err) {
      if (isTransientError(err) && primaryModel !== FALLBACK_MODEL) {
        const reason = err instanceof Error ? err.message.slice(0, 80) : String(err).slice(0, 80);
        console.warn(`[agent-exec] ${primaryModel} transient error — falling back to ${FALLBACK_MODEL} (${reason})`);
        response = await client.messages.create(makeParams(currentMessages, FALLBACK_MODEL), reqOptions);
      } else {
        throw err;
      }
    }

    // Handle pause_turn continuation (server tools may pause the turn). Cap
    // iteration count so a misbehaving pause_turn loop surfaces as a loud
    // throw instead of hanging the caller until the 300s function timeout.
    // See MAX_PAUSE_TURN_CONTINUATIONS comment above.
    let pauseTurnCount = 0;
    while (response.stop_reason === "pause_turn") {
      if (pauseTurnCount >= MAX_PAUSE_TURN_CONTINUATIONS) {
        throw new Error(
          `[agent-exec] executeAgent exceeded ${MAX_PAUSE_TURN_CONTINUATIONS} pause_turn continuations — possible pause-loop`,
        );
      }
      pauseTurnCount++;
      currentMessages = [
        ...currentMessages,
        { role: "assistant" as const, content: response.content },
      ];
      response = await client.messages.create(makeParams(currentMessages), reqOptions);
    }

    const textBlock = response.content.find((b) => b.type === "text");
    const toolCalls: ToolCall[] = response.content
      .filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
      .map((b) => ({ name: b.name, input: b.input as Record<string, unknown> }));

    // Chunk 0.5 diagnostic: log usage cache fields for cache visibility (mirror
    // of the streamAgent log). Front-loaded format so values fit in Vercel's
    // log-table preview window. See streamAgent comment for rationale.
    {
      const cr = (response.usage as { cache_read_input_tokens?: number }).cache_read_input_tokens ?? 0;
      const cw = (response.usage as { cache_creation_input_tokens?: number }).cache_creation_input_tokens ?? 0;
      const it = response.usage.input_tokens;
      const ot = response.usage.output_tokens;
      console.warn(`CACHE r=${cr} w=${cw} i=${it} o=${ot} ${response.model}`);
    }

    return {
      content: textBlock?.type === "text" ? textBlock.text : "",
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    };
  }

  async function* streamAgent(
    config: AgentConfig,
    messages: ChatMessage[],
  ): AsyncIterable<StreamChunk> {
    const model = config.model ?? DEFAULT_MODEL;
    const maxTokens = config.maxTokens ?? DEFAULT_MAX_TOKENS;
    const tools = config.tools ?? [];
    const sdkTools = tools.length > 0 ? prepareSdkTools(tools) : undefined;
    const toolChoice = config.toolChoice
      ? (config.toolChoice as SdkToolChoice)
      : undefined;
    const toolExecutor = config.toolExecutor;

    // ── Tool logging ──────────────────────────────────────────────────────
    if (tools.length > 0) {
      const toolNames = tools.map((t) => ("name" in t ? t.name : "unknown"));
      console.warn(`[agent-exec] Tools available: [${toolNames.join(", ")}] | executor: ${toolExecutor ? "yes" : "no"}`);
    } else {
      console.warn("[agent-exec] No tools passed to agent");
    }

    // Chunk 0.5 cache-debug: precompute prefix/tools length + hash here so we
    // can consolidate them with the per-turn CACHE log later. Vercel's log
    // table only shows the LATEST warn per step, so we emit one combined line.
    const _spLen = config.systemBlocks.staticPrefix.length;
    const _vsLen = config.systemBlocks.variableSuffix.length;
    let _spHash = 0;
    for (let i = 0; i < config.systemBlocks.staticPrefix.length; i++) {
      _spHash = (_spHash * 31 + config.systemBlocks.staticPrefix.charCodeAt(i)) | 0;
    }
    const _toolsJson = sdkTools ? JSON.stringify(sdkTools) : "";
    let _toolsHash = 0;
    for (let i = 0; i < _toolsJson.length; i++) {
      _toolsHash = (_toolsHash * 31 + _toolsJson.charCodeAt(i)) | 0;
    }
    const _prefixSig = `sp=${_spLen}/h${_spHash} vs=${_vsLen} tools=${_toolsJson.length}/h${_toolsHash}`;

    const sdkMessages: SdkMessageParam[] = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    for (let turn = 0; turn <= MAX_TOOL_CONTINUATIONS; turn++) {
      let currentToolName: string | null = null;
      let currentToolJson = "";
      let stream: ReturnType<typeof client.messages.stream>;
      let streamSucceeded = false;
      let activeModel = model;

      // Build attempt schedule: retry primary model, then fall back to Haiku.
      // Haiku handles interviews/extraction well — users keep Sonnet quality when
      // available but don't get stuck when the API is overloaded.
      const canFallback = model !== FALLBACK_MODEL;
      const attempts: Array<{ attemptModel: string; delay: number }> = [];
      for (let i = 0; i <= MAX_STREAM_RETRIES; i++) {
        attempts.push({ attemptModel: model, delay: i > 0 ? STREAM_RETRY_BASE_MS * i : 0 });
      }
      if (canFallback) {
        attempts.push({ attemptModel: FALLBACK_MODEL, delay: STREAM_RETRY_BASE_MS });
      }

      for (let idx = 0; idx < attempts.length; idx++) {
        const { attemptModel, delay } = attempts[idx];
        if (delay > 0) {
          await new Promise((r) => setTimeout(r, delay));
        }
        activeModel = attemptModel;
        // Track text vs non-text yields separately. Text chunks are accumulated
        // by the caller (dangerous to duplicate on retry), but server_tool_start,
        // tool_call, and source_url chunks are handled idempotently downstream
        // (dedup'd or harmlessly duplicated). This means when Anthropic hits an
        // overloaded_error mid-stream AFTER the agent has already invoked a
        // server tool like web_search, we can still retry/fall back to Haiku
        // instead of hard-failing the dispatch.
        let yieldedText = false;
        try {
          stream = client.messages.stream(
            {
              model: activeModel,
              max_tokens: maxTokens,
              system: buildSystemContent(config.systemBlocks),
              messages: sdkMessages,
              ...(sdkTools && { tools: sdkTools }),
              ...(toolChoice && turn === 0 && { tool_choice: toolChoice }),
            },
            config.signal ? { signal: config.signal } : undefined,
          );

          for await (const event of stream) {
            if (event.type === "content_block_start") {
              const block = event.content_block as { type: string; name?: string };
              if (block.type === "tool_use") {
                currentToolName = block.name ?? null;
                currentToolJson = "";
              } else if (block.type === "server_tool_use") {
                console.warn(`[agent-exec] SERVER TOOL CALL: ${block.name}`);
                yield { type: "server_tool_start", toolName: block.name ?? "unknown" };
                // Intentionally NOT setting yieldedText — server tool start is
                // a transient signal, the caller yields a tool_activity event
                // that can be safely re-sent on retry.
              }
            } else if (event.type === "content_block_delta") {
              if (event.delta.type === "text_delta") {
                yield { type: "text", content: event.delta.text };
                yieldedText = true;
              } else if (event.delta.type === "input_json_delta") {
                currentToolJson += event.delta.partial_json;
              }
            } else if (event.type === "content_block_stop" && currentToolName) {
              try {
                const input = JSON.parse(currentToolJson) as Record<string, unknown>;
                console.warn(`[agent-exec] CUSTOM TOOL CALL: ${currentToolName} | input: ${JSON.stringify(input).slice(0, 200)}`);
                yield { type: "tool_call", name: currentToolName, input };
                // Also NOT setting yieldedText — custom tool calls are
                // idempotent signals and the caller handles duplicates.
              } catch (err) {
                // AE-F3: silent skip here drops tool calls without trace. If an
                // LLM hallucinates non-parseable tool arguments, the Execution
                // Theater never sees a tool_call event — the specialist
                // produces a deliverable referencing research that never ran.
                // Log the tool name + raw JSON prefix so operators can grep for
                // misbehaving tools. See modular-audit-findings.md § 2.1 AE-F3.
                console.warn(
                  `[agent-exec] malformed tool JSON — skipping tool_use for ${currentToolName}`,
                  err instanceof Error ? err.message : err,
                  `raw: ${currentToolJson.slice(0, 200)}`,
                );
              }
              currentToolName = null;
              currentToolJson = "";
            }
          }

          streamSucceeded = true;
          if (activeModel !== model) {
            console.warn(`[agent-exec] Succeeded with fallback model ${activeModel} (primary ${model} was overloaded)`);
          }
          break; // Stream completed successfully
        } catch (err) {
          // Deliberate user cancel short-circuits everything — don't retry,
          // don't degrade to `truncated`, just re-throw. Any partial text
          // already yielded stays with the caller; the workflow's top-level
          // catch in `workflow.ts` detects APIUserAbortError and finalizes
          // the run as `cancelled` rather than surfacing a failure UI.
          if (err instanceof Anthropic.APIUserAbortError) {
            throw err;
          }

          const transient = isTransientError(err);

          // Happy-path retry: error is transient AND no real text has been
          // committed yet. Text chunks are appended to the caller's
          // fullContent accumulator, so retrying after text would produce
          // doubled output. Non-text yields (server_tool_start, tool_call,
          // source_url) are safe to re-emit — see yieldedText comment above.
          //
          // Retryable classes: overloaded (529), rate limit (429), 5xx,
          // and network-level transport errors. See isTransientError().
          if (transient && !yieldedText && idx < attempts.length - 1) {
            const next = attempts[idx + 1];
            const label = next.attemptModel !== model
              ? `falling back to ${next.attemptModel}`
              : `retry ${idx + 1}/${MAX_STREAM_RETRIES}`;
            const reason = err instanceof Error ? err.message.slice(0, 80) : String(err).slice(0, 80);
            console.warn(`[agent-exec] ${activeModel} transient error mid-stream — ${label} (${reason})`);
            continue;
          }

          // Degraded-graceful path: error is transient BUT text has already
          // been committed (Anthropic can fail mid-stream after yielding
          // text chunks between server tool calls). A clean retry would
          // duplicate the committed text, and a hard throw kills the whole
          // dispatch. Instead, yield `truncated` so the caller marks the
          // specialist output as incomplete, then return cleanly. The
          // caller already handles `truncated` — max_tokens hits the same
          // path — so no downstream changes are needed. The partial output
          // + truncation note flows through review and the dispatch
          // completes instead of hard-failing.
          if (transient && yieldedText) {
            const reason = err instanceof Error ? err.message.slice(0, 80) : String(err).slice(0, 80);
            console.warn(`[agent-exec] ${activeModel} transient error after text committed — ending stream with partial content (${reason})`);
            yield { type: "truncated" };
            return;
          }

          // Non-transient errors or transient-no-text at the final attempt:
          // bail. No safe way to recover and the caller needs to see the
          // error to surface a user-facing message.
          throw err;
        }
      }

      let finalMessage: Anthropic.Message;
      try {
        finalMessage = await stream!.finalMessage();
      } catch (err) {
        // AE-F2: finalMessage() throw post-successful-stream means we lose
        // usage accounting + source URLs for this turn. Emit accumulated
        // prior-turn tokens (the fall-through `break` path at the bottom of
        // this function used to do this via line 454) before returning, then
        // yield `truncated` so the caller marks the specialist output as
        // incomplete. Silent catch here violates the no-silent-catch invariant
        // and masked exactly the "Execution Theater shows no sources" class
        // of bug. See modular-audit-findings.md § 2.1 AE-F2.
        console.warn(
          "[agent-exec] finalMessage() failed post-stream — yielding truncated",
          err instanceof Error ? err.message : err,
        );
        if (totalInputTokens > 0 || totalOutputTokens > 0) {
          yield { type: "usage", inputTokens: totalInputTokens, outputTokens: totalOutputTokens };
        }
        yield { type: "truncated" };
        return;
      }

      totalInputTokens += finalMessage.usage.input_tokens;
      totalOutputTokens += finalMessage.usage.output_tokens;

      // Chunk 0.5 diagnostic: per-turn cache + prefix-signature emit. Surfaces
      // both as a Vercel log line AND as an SSE `usage` chunk that flows into
      // the HAR — so cache hits/misses can be verified from either source.
      // Goes per-turn (not at end of stream) so multi-turn dispatches expose
      // whether turns 2+ hit the cache (they should: same prefix as turn 1).
      {
        const cr = (finalMessage.usage as { cache_read_input_tokens?: number }).cache_read_input_tokens ?? 0;
        const cw = (finalMessage.usage as { cache_creation_input_tokens?: number }).cache_creation_input_tokens ?? 0;
        const it = finalMessage.usage.input_tokens;
        const ot = finalMessage.usage.output_tokens;
        console.warn(`CACHE r=${cr} w=${cw} i=${it} o=${ot} ${_prefixSig} ${activeModel}`);
        // Per-turn usage chunk with cache + prefix signature. The
        // workflow-steps consumer accumulates inputTokens/outputTokens across
        // chunks already, so emitting per-turn is safe; we drop the
        // end-of-stream totals emit below to avoid double-counting.
        yield {
          type: "usage",
          inputTokens: it,
          outputTokens: ot,
          cacheReadTokens: cr,
          cacheCreationTokens: cw,
          model: activeModel,
          staticPrefixLen: _spLen,
          staticPrefixHash: _spHash,
          variableSuffixLen: _vsLen,
          toolsLen: _toolsJson.length,
          toolsHash: _toolsHash,
        };
      }

      if (finalMessage.stop_reason === "max_tokens") {
        yield { type: "truncated" };
        break;
      }

      // ── Extract source URLs from ALL content blocks, every turn ──────
      // Runs regardless of stop_reason — catches web_search, web_fetch,
      // and any future server tool that includes URLs in its response.
      //
      // AE-F4: turn-scoped dedup Set. Two extraction paths run on the same
      // finalMessage — the structured pass (web_search_tool_result /
      // web_fetch server_tool_use) and the fallback regex over stringified
      // content. Pre-fix, URLs that appeared in BOTH paths (common — the
      // structured block is itself part of the stringified content) were
      // double-emitted as SSE events. The DB is shielded by the
      // workflow_source_urls (output_id, url) UNIQUE + ignoreDuplicates,
      // but every client receives duplicates on the wire. The Set is the
      // coordination primitive — both paths check-then-add. Scoped tightly
      // to this finalMessage block; does NOT span the later custom-tool
      // extraction at the bottom of this function (different turn / data
      // source). See modular-audit-findings.md § 2.1 AE-F4.
      const yieldedUrls = new Set<string>();
      for (const block of finalMessage.content) {
        const b = block as unknown as Record<string, unknown>;
        // web_search structured results — have URLs with titles
        if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
          for (const result of b.content) {
            const r = result as Record<string, unknown>;
            if (r.type === "web_search_result" && typeof r.url === "string" && !yieldedUrls.has(r.url)) {
              yieldedUrls.add(r.url);
              yield { type: "source_url", url: r.url, title: typeof r.title === "string" ? r.title : undefined, toolName: "web_search" };
            }
          }
        }
        // web_fetch — the fetched URL is in the server_tool_use input
        if (b.type === "server_tool_use" && typeof b.name === "string" && b.name.startsWith("web_fetch")) {
          const input = b.input as Record<string, unknown> | undefined;
          if (input && typeof input.url === "string" && !yieldedUrls.has(input.url)) {
            yieldedUrls.add(input.url);
            yield { type: "source_url", url: input.url, title: undefined, toolName: "web_fetch" };
          }
        }
      }
      // Fallback: stringify all content and extract any valid URLs not caught above
      {
        const contentStr = JSON.stringify(finalMessage.content);
        for (const source of extractSourceUrls(contentStr)) {
          if (yieldedUrls.has(source.url)) continue;
          yieldedUrls.add(source.url);
          yield { type: "source_url", url: source.url, title: source.title, toolName: "web_search" };
        }
      }

      // Handle pause_turn — server tool paused, continue the turn
      if (finalMessage.stop_reason === "pause_turn") {
        sdkMessages.push({ role: "assistant", content: finalMessage.content });
        continue;
      }

      // Handle custom tool use continuations
      if (finalMessage.stop_reason === "tool_use" && sdkTools) {
        const toolUseBlocks = finalMessage.content.filter(
          (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
        );

        if (toolUseBlocks.length === 0) break;

        const toolResults: Array<{
          type: "tool_result";
          tool_use_id: string;
          content: string;
        }> = [];

        for (const block of toolUseBlocks) {
          const blockInput = block.input as Record<string, unknown>;

          if (isServerToolName(block.name, tools)) {
            // Server tools handled by Anthropic infrastructure — shouldn't reach here
            toolResults.push({
              type: "tool_result",
              tool_use_id: block.id,
              content: "Acknowledged.",
            });
          } else if (toolExecutor) {
            // Execute custom tool (Exa, etc.)
            console.warn(`[agent-exec] EXECUTING CUSTOM TOOL: ${block.name} | input: ${JSON.stringify(blockInput).slice(0, 200)}`);
            try {
              const result = await toolExecutor(block.name, blockInput, config.signal);
              console.warn(`[agent-exec] TOOL RESULT (${block.name}): ${result.slice(0, 150)}...`);
              toolResults.push({
                type: "tool_result",
                tool_use_id: block.id,
                content: result,
              });
              // Extract source URLs from any custom tool result (Exa, future tools)
              for (const source of extractSourceUrls(result)) {
                yield { type: "source_url", url: source.url, title: source.title, toolName: block.name };
              }
            } catch (error) {
              const errMsg = error instanceof Error ? error.message : "Tool execution failed";
              console.error(`[agent-exec] TOOL ERROR (${block.name}): ${errMsg}`);
              toolResults.push({
                type: "tool_result",
                tool_use_id: block.id,
                content: `Error: ${errMsg}`,
              });
            }
          } else {
            // No executor — acknowledge (backward compatibility)
            toolResults.push({
              type: "tool_result",
              tool_use_id: block.id,
              content: "Acknowledged.",
            });
          }
        }

        sdkMessages.push({ role: "assistant", content: finalMessage.content });
        sdkMessages.push({ role: "user", content: toolResults });
        continue;
      }

      break;
    }

    // Chunk 0.5 diagnostic: per-turn usage chunks now emit inside the loop
    // (carrying that turn's cache + prefix-signature numbers). The
    // end-of-stream totals emit was dropped to avoid double-counting — the
    // workflow-steps consumer accumulates inputTokens/outputTokens across
    // chunks. `totalInputTokens` / `totalOutputTokens` locals are kept for
    // intra-function reasoning; nothing is yielded from them here.
    void totalInputTokens;
    void totalOutputTokens;
  }

  return { executeAgent, streamAgent };
}
