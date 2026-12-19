/**
 * =============================================================================
 * BillBuddy AI — Preview Server Safe Structured Logging Module
 * =============================================================================
 * Feature Overview:
 *   Provides structured INFO and ERROR logging for the AI Studio Node preview
 *   API bridge while guaranteeing that binary buffers, base64 inline data,
 *   raw document contents, authorization tokens, and API keys are never logged.
 *
 * Use Cases:
 *   1. Function Call Tracing: Logs every server function invocation and its
 *      sanitized metadata arguments.
 *   2. Gemini Call Auditing: Logs model names, prompts, schema config, stripped
 *      attachment summaries, and structured JSON outputs.
 *   3. Error Diagnostics: Logs caught exceptions clearly without leaking
 *      secrets or user document bytes.
 * =============================================================================
 */

const SENSITIVE_KEYS = new Set([
  'apikey',
  'api_key',
  'gemini_api_key',
  'authorization',
  'token',
  'idtoken',
  'data',
  'buffer',
  'inline_data',
  'base64',
  'content',
]);

/**
 * Recursively sanitize values before logging so inline binary/base64 payloads
 * and secret keys are stripped.
 *
 * @param value Arbitrary value to sanitize.
 * @param maxStrLen Maximum character length retained for plain strings.
 * @returns Log-safe JSON-serializable structure.
 */
export function sanitizeForLog(value: unknown, maxStrLen = 1200): unknown {
  if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'number') {
    return value;
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return `<inline-bytes:${value.byteLength}B stripped>`;
  }
  if (typeof value === 'string') {
    return value.length > maxStrLen
      ? `${value.slice(0, maxStrLen)}...<truncated:${value.length} chars>`
      : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForLog(item, maxStrLen));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        if (Buffer.isBuffer(v) || v instanceof Uint8Array) {
          out[k] = `<stripped-bytes:${v.byteLength}B>`;
        } else if (typeof v === 'string') {
          out[k] = `<stripped:${v.length} chars>`;
        } else {
          out[k] = '<stripped>';
        }
      } else {
        out[k] = sanitizeForLog(v, maxStrLen);
      }
    }
    return out;
  }
  return String(value);
}

/**
 * Log a server function call at INFO level with sanitized parameters.
 *
 * @param fnName Function identifier.
 * @param params Named arguments passed to the function.
 */
export function logFunctionCall(fnName: string, params: Record<string, unknown> = {}): void {
  console.info(
    `[BillBuddy:INFO] CALL ${fnName} | params=${JSON.stringify(sanitizeForLog(params))}`,
  );
}

/**
 * Log a Gemini API interaction at INFO or ERROR level with inline data stripped.
 *
 * @param entry Structured metadata covering stage, model, prompt, config, attachments, and output/error.
 */
export function logGenAiCall(entry: {
  stage: 'request' | 'response' | 'error';
  model: string;
  prompt: string;
  config: Record<string, unknown>;
  attachments: Array<Record<string, unknown>>;
  output?: unknown;
  error?: string;
}): void {
  const payload = sanitizeForLog(entry, 4000);
  if (entry.stage === 'error') {
    console.error(`[BillBuddy:ERROR] GENAI ERROR | ${JSON.stringify(payload)}`);
    return;
  }
  console.info(`[BillBuddy:INFO] GENAI ${entry.stage.toUpperCase()} | ${JSON.stringify(payload)}`);
}

/**
 * Log a caught server error cleanly with contextual metadata.
 *
 * @param context Short description of the operation that failed.
 * @param error Caught error object.
 */
export function logServerError(context: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[BillBuddy:ERROR] ${context} | ${message}`);
}
