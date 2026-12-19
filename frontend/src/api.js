/**
 * =============================================================================
 * BillBuddy AI — Backend API Client Module
 * =============================================================================
 * Feature Overview:
 *   Handles all HTTP communication with the BillBuddy AI backend (`/api/health`
 *   and `POST /api/extract`). Automatically attaches the verified Firebase
 *   Authentication Bearer ID token on protected endpoints and converts HTTP
 *   failures into friendly, retryable errors without ever mocking results.
 *
 * Use Cases:
 *   1. Authenticated Extraction Upload: Submits multipart FormData containing
 *      the required purchase bill plus optional warranty document and serial
 *      number photo to `POST /api/extract`.
 *   2. Token Refresh Recovery: Automatically refreshes an expired ID token once
 *      if the backend returns HTTP 401 before surfacing an auth error.
 *   3. Deployment Health Check: Queries `GET /api/health` without auth.
 * =============================================================================
 */

import { FRONTEND_CONFIG } from './config.js';
import { getFirebaseIdToken } from './firebase.js';
import { logClientCall, logClientError } from './logger.js';

/**
 * Safely parse a JSON error message from a non-2xx backend response.
 *
 * @param {Response} response - Fetch Response object.
 * @returns {Promise<string>} User-friendly error message.
 */
async function readErrorMessage(response) {
  try {
    const payload = await response.json();
    if (typeof payload?.detail === 'string' && payload.detail.trim()) {
      return payload.detail.trim();
    }
    if (typeof payload?.error === 'string' && payload.error.trim()) {
      return payload.error.trim();
    }
  } catch {
    // Non-JSON response body
  }
  if (response.status === 401) {
    return 'Please sign in with Google to analyze your documents.';
  }
  if (response.status === 413) {
    return `One or more files exceed the size limit (${FRONTEND_CONFIG.upload.maxImageSizeMb} MB for images, ${FRONTEND_CONFIG.upload.maxPdfSizeMb} MB for PDFs).`;
  }
  return `Extraction request failed (HTTP ${response.status}). Please try again.`;
}

/**
 * Call the unauthenticated GET /api/health endpoint to inspect backend status.
 *
 * @returns {Promise<Record<string, unknown>>} Health JSON payload.
 */
export async function checkApiHealth() {
  logClientCall('checkApiHealth');
  try {
    const response = await fetch(FRONTEND_CONFIG.endpoints.health, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Health check failed (HTTP ${response.status}).`);
    }
    return await response.json();
  } catch (error) {
    logClientError('checkApiHealth', error);
    throw error;
  }
}

/**
 * Upload compressed bill, optional warranty document, and optional serial
 * number photo to POST /api/extract with the user's Firebase ID token.
 *
 * @param {{ bill: File, warranty?: File | null, serialPhoto?: File | null }} files - Files to extract.
 * @returns {Promise<Record<string, unknown>>} Validated ExtractionResponse from server.
 */
export async function extractBillDocuments({ bill, warranty = null, serialPhoto = null }) {
  logClientCall('extractBillDocuments', {
    billName: bill?.name,
    billSize: bill?.size,
    warrantyName: warranty?.name ?? null,
    warrantySize: warranty?.size ?? null,
    serialPhotoName: serialPhoto?.name ?? null,
    serialPhotoSize: serialPhoto?.size ?? null,
  });

  if (!bill) {
    throw new Error('Please upload a purchase bill / invoice first.');
  }

  const executeRequest = async (forceTokenRefresh) => {
    const idToken = await getFirebaseIdToken(forceTokenRefresh);
    const formData = new FormData();
    formData.append('bill', bill, bill.name);
    if (warranty) {
      formData.append('warranty', warranty, warranty.name);
    }
    if (serialPhoto) {
      formData.append('serialPhoto', serialPhoto, serialPhoto.name);
    }

    return fetch(FRONTEND_CONFIG.endpoints.extract, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      body: formData,
    });
  };

  try {
    let response = await executeRequest(false);

    // Retry once with a forced token refresh if the cached ID token just expired
    if (response.status === 401) {
      logClientCall('extractBillDocuments.refreshTokenRetry');
      response = await executeRequest(true);
    }

    if (!response.ok) {
      const detail = await readErrorMessage(response);
      throw new Error(detail);
    }

    const data = await response.json();
    logClientCall('extractBillDocuments.success', {
      modelUsed: data.modelUsed,
      warrantyStatus: data.warrantyStatus,
      uncertainCount: Array.isArray(data.uncertainFields) ? data.uncertainFields.length : 0,
      clauseCount: Array.isArray(data.clauses) ? data.clauses.length : 0,
      serialMismatch: Boolean(data.serialMismatch),
    });
    return data;
  } catch (error) {
    logClientError('extractBillDocuments', error);
    if (error instanceof TypeError && error.message.toLowerCase().includes('fetch')) {
      throw new Error('Could not reach the BillBuddy AI server. Check your connection and retry.');
    }
    throw error instanceof Error
      ? error
      : new Error('Could not read the uploaded documents. Please check clarity and try again.');
  }
}
