/**
 * SSE keep-alive heartbeat. Emits a comment-line ping (`: keepalive <ts>\n\n`)
 * into an SSE ReadableStream controller at a fixed interval so the HTTP
 * response never goes fully idle during long Sonnet tool_use phases or between
 * workflow steps. Comment lines (starting with `:`) are SSE-spec-ignored — our
 * client parser at `src/components/chat/sse-processor.ts` only processes
 * `data: `-prefixed lines, so pings are silently dropped there too.
 *
 * The helper self-heals: if `controller.enqueue` throws (client disconnected,
 * controller already closed), it clears its own interval and stops emitting.
 * Callers should still call `stop()` in their stream teardown `finally` to
 * cover the normal exit path.
 */

export interface SseKeepalive {
  /** Cancel the keep-alive interval. Safe to call multiple times. */
  stop: () => void;
}

export interface SseKeepaliveOptions {
  /** Milliseconds between pings. Default: 15_000 (15s). */
  intervalMs?: number;
}

interface KeepaliveController {
  enqueue(chunk: Uint8Array): void;
}

interface KeepaliveEncoder {
  encode(input: string): Uint8Array;
}

const DEFAULT_INTERVAL_MS = 15_000;

export function startSseKeepalive(
  controller: KeepaliveController,
  encoder: KeepaliveEncoder,
  options: SseKeepaliveOptions = {},
): SseKeepalive {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  let handle: ReturnType<typeof setInterval> | null = setInterval(() => {
    try {
      controller.enqueue(encoder.encode(`: keepalive ${Date.now()}\n\n`));
    } catch {
      // Controller closed — client disconnected or stream already ended.
      // Clear ourselves so we stop doing useless work; the controller's own
      // `finally` block will call stop() again but that's a no-op.
      if (handle !== null) {
        clearInterval(handle);
        handle = null;
      }
    }
  }, intervalMs);

  return {
    stop: () => {
      if (handle !== null) {
        clearInterval(handle);
        handle = null;
      }
    },
  };
}
