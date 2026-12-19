/**
 * =============================================================================
 * BillBuddy AI — AI Studio Preview Server Centralized Configuration
 * =============================================================================
 * Feature Overview:
 *   Mirrors /backend/config.py for the local AI Studio Node.js Vite preview
 *   middleware so live end-to-end testing works directly inside AI Studio
 *   (where Python pip is unavailable) while keeping all model names, upload
 *   limits (4 MB images, 20 MB PDFs), MIME rules, and India timezone settings
 *   in a single config file.
 *
 * Use Cases:
 *   1. Centralized Model Selection: Declares PRIMARY_GEMINI_MODEL
 *      ('gemini-4-hydrogen'), FALLBACK_GEMINI_MODEL ('gemini-3.8-flash'), and
 *      SAFETY_FALLBACK_GEMINI_MODEL ('gemini-helium') in one place.
 *   2. Upload Security Limits: Enforces 4 MB max for images and 20 MB max for
 *      PDFs so multi-page warranty handbooks and digital invoices upload cleanly.
 *   3. Consistent Parity: Keeps the preview API contract aligned with the
 *      FastAPI production backend (/backend/main.py).
 * =============================================================================
 */

import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

// Load local .env files if present without overriding platform-injected secrets
for (const envCandidate of ['.env.local', '.env', 'backend/.env']) {
  const resolved = path.resolve(process.cwd(), envCandidate);
  if (fs.existsSync(resolved)) {
    dotenv.config({ path: resolved, override: false });
  }
}

export const APP_CONFIG = {
  appName: 'BillBuddy AI: Scan to Claim',
  team: 'ClaimCraft',
  version: '1.0.0',
  timezone: 'Asia/Kolkata',
  primaryModel: process.env.GEMINI_PRIMARY_MODEL || 'gemini-4-hydrogen',
  fallbackModel: process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.8-flash',
  safetyFallbackModel: process.env.GEMINI_SAFETY_FALLBACK_MODEL || 'gemini-helium',
  userAgent: 'aistudio-build',
  maxImageSizeBytes: 4 * 1024 * 1024, // 4 MB max for compressed images
  maxImageSizeMb: 4,
  maxPdfSizeBytes: 20 * 1024 * 1024, // 20 MB max for PDF bills & warranty handbooks
  maxPdfSizeMb: 20,
  maxInlinePdfBytesForGemini: 15 * 1024 * 1024,
  maxExtractedTextChars: 80000,
  minSelectablePdfTextChars: 40,
  allowedImageMimeTypes: new Set([
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
  ]),
  allowedPdfMimeTypes: new Set(['application/pdf']),
  coreExtractionFields: [
    'productName',
    'brand',
    'modelNumber',
    'serialNumber',
    'serialFromPhoto',
    'sellerName',
    'invoiceNumber',
    'purchaseDate',
    'warrantyMonths',
    'returnDays',
  ] as const,
} as const;

export const GEMINI_MODEL_CHAIN: readonly string[] = Array.from(
  new Set([
    APP_CONFIG.primaryModel,
    APP_CONFIG.fallbackModel,
    APP_CONFIG.safetyFallbackModel,
  ]),
);

/**
 * Resolve the active Firebase project ID from environment variables or
 * firebase-applet-config.json so Firebase ID tokens can be verified.
 *
 * @returns Firebase project ID string or empty string if unconfigured.
 */
export function resolveFirebaseProjectId(): string {
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv) {
    return fromEnv;
  }
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
      return (parsed.projectId || '').trim();
    }
  } catch {
    // Fallback to empty string; auth module will report a clear configuration error.
  }
  return '';
}

/**
 * Resolve raw server-side Gemini API key from supported environment variables
 * (never logging or exposing the value).
 *
 * @returns Trimmed key or empty string if absent.
 */
function resolveRawGeminiApiKey(): string {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  for (const candidate of candidates) {
    const trimmed = (candidate || '').trim();
    if (trimmed && trimmed !== 'MY_GEMINI_API_KEY') {
      return trimmed;
    }
  }
  return '';
}

/**
 * Check whether a non-placeholder server-side Gemini API key is configured.
 *
 * @returns True if a Gemini API key is present in server environment variables.
 */
export function isGeminiApiKeyConfigured(): boolean {
  return Boolean(resolveRawGeminiApiKey());
}

/**
 * Retrieve the server-side GEMINI_API_KEY from environment variables.
 *
 * @returns Trimmed API key string.
 * @throws Error if GEMINI_API_KEY is missing.
 */
export function getGeminiApiKey(): string {
  const key = resolveRawGeminiApiKey();
  if (!key) {
    throw new Error('GEMINI_API_KEY_MISSING: GEMINI_API_KEY is not configured in the server environment.');
  }
  return key;
}
