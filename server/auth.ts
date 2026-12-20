/**
 * =============================================================================
 * BillBuddy AI — Cryptographic Firebase ID Token Verifier (Preview Server)
 * =============================================================================
 * Feature Overview:
 *   Verifies Firebase Auth RS256 ID tokens sent via `Authorization: Bearer`
 *   using Google's official public x509 signing certificates and Node's
 *   built-in `node:crypto` library, matching Firebase's documented token
 *   verification specification without requiring Admin SDK IAM access.
 *
 * Use Cases:
 *   1. Route Protection: Rejects any `/api/extract` call lacking a valid,
 *      unexpired Google/Firebase ID token issued for this project.
 *   2. Certificate Caching: Caches Google's public x509 keys honoring HTTP
 *      `Cache-Control` max-age headers to minimize external fetches.
 *   3. Claim Validation: Enforces RS256 algorithm, `aud === projectId`,
 *      `iss === https://securetoken.google.com/<projectId>`, `exp > now`,
 *      and non-empty `sub` (UID).
 * =============================================================================
 */

import crypto from 'node:crypto';
import { resolveFirebaseProjectId } from './config.ts';
import { logFunctionCall, logServerError } from './logger.ts';

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  name?: string;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> | null = null;
let certsExpiresAtMs = 0;

/**
 * Decode a base64url-encoded JWT segment into UTF-8 JSON.
 *
 * @param segment Base64url string segment.
 * @returns Parsed JSON object.
 */
function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  const raw = Buffer.from(padded, 'base64').toString('utf-8');
  return JSON.parse(raw) as T;
}

/**
 * Fetch and cache Google's public x509 signing certificates for Firebase Auth.
 *
 * @param forceRefresh Bypass cache when encountering an unknown key ID.
 * @returns Map of kid -> PEM x509 certificate.
 */
async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < certsExpiresAtMs) {
    return cachedCerts;
  }
  logFunctionCall('getGooglePublicCerts', { forceRefresh });
  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) {
    throw new Error(`Failed to fetch Firebase public keys (HTTP ${response.status}).`);
  }
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await response.json()) as Record<string, string>;
  cachedCerts = certs;
  certsExpiresAtMs = now + Math.max(60, maxAgeSec) * 1000;
  return certs;
}

/**
 * Verify a Firebase Auth ID token from an Authorization header.
 *
 * @param authorizationHeader Raw HTTP Authorization header string.
 * @returns Verified AuthenticatedUser object.
 * @throws Error with user-friendly message if authentication fails.
 */
export async function verifyFirebaseBearerToken(
  authorizationHeader: string | undefined,
): Promise<AuthenticatedUser> {
  logFunctionCall('verifyFirebaseBearerToken', { hasAuthorization: Boolean(authorizationHeader) });

  if (!authorizationHeader || !authorizationHeader.toLowerCase().startsWith('bearer ')) {
    throw new Error('Missing or invalid Authorization header. Please sign in with Google.');
  }

  const token = authorizationHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token. Please sign in again.');
  }

  const projectId = resolveFirebaseProjectId();
  if (!projectId) {
    throw new Error('Server Firebase projectId is not configured.');
  }

  try {
    const [headerB64, payloadB64, signatureB64] = parts;
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
    const payload = decodeBase64UrlJson<{
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      name?: string;
    }>(payloadB64);

    if (header.alg !== 'RS256' || !header.kid) {
      throw new Error('Unsupported token algorithm or missing key ID.');
    }

    let certs = await getGooglePublicCerts(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await getGooglePublicCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) {
      throw new Error('Token signing key not recognized.');
    }

    const sigNormalized = signatureB64.replace(/-/g, '+').replace(/_/g, '/');
    const sigPadded = sigNormalized.padEnd(
      sigNormalized.length + ((4 - (sigNormalized.length % 4)) % 4),
      '=',
    );
    const signatureBuf = Buffer.from(sigPadded, 'base64');
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();

    if (!verifier.verify(certPem, signatureBuf)) {
      throw new Error('Token signature verification failed.');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
      throw new Error('Sign-in session expired. Please sign in with Google again.');
    }
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
      throw new Error('Token issued-at timestamp is invalid.');
    }
    if (payload.aud !== projectId) {
      throw new Error('Token audience does not match this Firebase project.');
    }
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      throw new Error('Token issuer is invalid.');
    }
    if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
      throw new Error('Token subject UID is missing or invalid.');
    }

    return {
      uid: payload.sub,
      email: payload.email,
      name: payload.name,
    };
  } catch (error) {
    logServerError('verifyFirebaseBearerToken', error);
    throw new Error(
      error instanceof Error
        ? error.message
        : 'Invalid or expired Google sign-in session. Please sign in again.',
    );
  }
}
