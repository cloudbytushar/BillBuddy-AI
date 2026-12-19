/**
 * =============================================================================
 * BillBuddy AI — Frontend Safe Structured Logger Module
 * =============================================================================
 * Feature Overview:
 *   Provides centralized INFO and ERROR logging for client-side functions while
 *   automatically stripping raw File/Blob binary contents, data URLs, and auth
 *   tokens so user documents and credentials are never leaked to browser logs.
 *
 * Use Cases:
 *   1. Function Tracing: Records client function calls with sanitized metadata.
 *   2. Error Visibility: Logs caught UI, Auth, compression, and API errors with
 *      actionable context while keeping user-facing messages friendly.
 * =============================================================================
 */

const REDACTED_KEYS = new Set([
  'token',
  'idtoken',
  'authorization',
  'dataurl',
  'base64',
  'apikey',
]);

/**
 * Sanitize client values before logging, stripping File/Blob contents and tokens.
 *
 * @param {unknown} value - Arbitrary value to sanitize.
 * @returns {unknown} Safe representation suitable for console logging.
 */
export function sanitizeClientLogValue(value) {
  if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'number') {
    return value;
  }
  if (typeof File !== 'undefined' && value instanceof File) {
    return { fileName: value.name, mimeType: value.type, sizeBytes: value.size };
  }
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    return { mimeType: value.type, sizeBytes: value.size };
  }
  if (typeof value === 'string') {
    if (value.startsWith('data:')) {
      return `<data-url stripped:${value.length} chars>`;
    }
    return value.length > 500 ? `${value.slice(0, 500)}...<truncated>` : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeClientLogValue(item));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        clean[k] = '<stripped>';
      } else {
        clean[k] = sanitizeClientLogValue(v);
      }
    }
    return clean;
  }
  return String(value);
}

/**
 * Log a frontend function invocation at INFO level with sanitized parameters.
 *
 * @param {string} fnName - Name of the invoked function.
 * @param {Record<string, unknown>} [params={}] - Named parameters passed to the function.
 */
export function logClientCall(fnName, params = {}) {
  console.info(`[BillBuddy:Client:INFO] CALL ${fnName}`, sanitizeClientLogValue(params));
}

/**
 * Log a caught frontend error with operation context.
 *
 * @param {string} context - Operation name where the error occurred.
 * @param {unknown} error - Caught error value.
 */
export function logClientError(context, error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[BillBuddy:Client:ERROR] ${context}: ${message}`, error);
}
