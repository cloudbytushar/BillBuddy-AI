/**
 * =============================================================================
 * BillBuddy AI — Vite Dev Server Preview API Middleware Plugin
 * =============================================================================
 * Feature Overview:
 *   Mounts an Express router inside Vite's development server so the AI Studio
 *   live preview container (Node.js runtime where Python pip is unavailable)
 *   serves the exact same Step 1 API contract as the production Python FastAPI
 *   backend (`/backend/main.py`):
 *     - GET  /api/health  (unauthenticated health probe)
 *     - POST /api/extract (authenticated multipart extraction with Gemini)
 *
 * Use Cases:
 *   1. Seamless AI Studio Preview Testing: Lets users sign in with Google,
 *      upload real receipts, large warranty PDFs (up to 20 MB), and serial
 *      photos, and inspect real Gemini extraction results live inside AI Studio.
 *   2. Exact Production Parity: Production Cloud Run deployments build the
 *      Dockerfile and run `/backend/main.py` (FastAPI + uvicorn) directly.
 *   3. Clear Diagnostics: Propagates actionable, privacy-safe error messages
 *      (auth, file limit, API key, quota, or OCR clarity) for easy retry.
 * =============================================================================
 */

import express from 'express';
import multer from 'multer';
import type { Plugin } from 'vite';
import { verifyFirebaseBearerToken } from './auth.ts';
import { APP_CONFIG, isGeminiApiKeyConfigured } from './config.ts';
import {
  buildValidatedExtractionResponse,
  extractSelectablePdfText,
  validateUploadedBuffer,
  type WarrantyTextSource,
} from './extraction.ts';
import { extractDocumentFields, transcribeWarrantyDocument } from './geminiClient.ts';
import { logFunctionCall, logServerError } from './logger.ts';

/**
 * Convert upstream Gemini or server errors into clear, safe user-facing messages
 * without ever exposing API keys or raw file bytes.
 *
 * @param error Caught error instance.
 * @returns { status: number, detail: string }
 */
function mapExtractionError(error: unknown): { status: number; detail: string } {
  const rawMessage = error instanceof Error ? error.message : String(error);

  if (/GEMINI_API_KEY_MISSING|not configured in the server environment/i.test(rawMessage)) {
    return {
      status: 503,
      detail:
        'GEMINI_API_KEY is not set on the server yet. Open Settings > Secrets in AI Studio, add GEMINI_API_KEY, and retry.',
    };
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b/i.test(rawMessage)) {
    return {
      status: 502,
      detail:
        'Gemini API key was rejected (unauthorized/invalid key). Verify GEMINI_API_KEY in Settings > Secrets and try again.',
    };
  }
  if (/RESOURCE_EXHAUSTED|\b429\b|quota/i.test(rawMessage)) {
    return {
      status: 429,
      detail:
        'Gemini API quota limit reached right now. Please wait a few seconds and click Retry.',
    };
  }
  if (/exceeds the .* limit|too large for inline OCR/i.test(rawMessage)) {
    return {
      status: 413,
      detail: rawMessage,
    };
  }
  if (/malformed JSON|empty response/i.test(rawMessage)) {
    return {
      status: 502,
      detail:
        'Could not read clear text from the uploaded file. Try a sharper photo or selectable PDF and click Retry.',
    };
  }

  return {
    status: 502,
    detail: `Could not analyze the uploaded documents with Gemini (${rawMessage.slice(0, 160)}). Please check document clarity and retry.`,
  };
}

/**
 * Create the Express router implementing GET /api/health and POST /api/extract.
 *
 * @returns Configured Express router instance.
 */
export function createPreviewApiRouter(): express.Router {
  const router = express.Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: APP_CONFIG.maxPdfSizeBytes, // Up to 20 MB for PDFs; 4 MB for images enforced per-slot
      files: 3,
    },
  });

  router.get('/health', (_req, res) => {
    logFunctionCall('previewApi.health');
    res.json({
      status: 'ok',
      service: APP_CONFIG.appName,
      team: APP_CONFIG.team,
      version: APP_CONFIG.version,
      timezone: APP_CONFIG.timezone,
      runtime: 'preview-bridge',
      geminiConfigured: isGeminiApiKeyConfigured(),
      limits: {
        maxImageMb: APP_CONFIG.maxImageSizeMb,
        maxPdfMb: APP_CONFIG.maxPdfSizeMb,
      },
      models: {
        primary: APP_CONFIG.primaryModel,
        fallback: APP_CONFIG.fallbackModel,
      },
    });
  });

  router.post('/extract', async (req, res) => {
    // Authenticate Firebase Bearer ID token BEFORE buffering up to 20 MB multipart uploads
    let user;
    try {
      user = await verifyFirebaseBearerToken(req.headers.authorization);
    } catch (authError) {
      res.status(401).json({
        detail:
          authError instanceof Error
            ? authError.message
            : 'Invalid or expired Google sign-in session. Please sign in again.',
      });
      return;
    }

    const handleUpload = upload.fields([
      { name: 'bill', maxCount: 1 },
      { name: 'warranty', maxCount: 1 },
      { name: 'serialPhoto', maxCount: 1 },
    ]);

    handleUpload(req, res, async (uploadErr) => {
      try {
        if (uploadErr) {
          if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
              detail: `Uploaded file exceeds the ${APP_CONFIG.maxPdfSizeMb} MB maximum PDF size limit.`,
            });
            return;
          }
          res.status(400).json({ detail: uploadErr.message || 'Invalid multipart upload.' });
          return;
        }

        const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
        const billFile = files.bill?.[0];
        const warrantyFile = files.warranty?.[0];
        const serialFile = files.serialPhoto?.[0];

        if (!billFile) {
          res.status(400).json({ detail: 'Purchase bill / invoice file is required.' });
          return;
        }

        logFunctionCall('previewApi.extract', {
          uid: user.uid,
          billFilename: billFile.originalname,
          billSizeBytes: billFile.size,
          hasWarranty: Boolean(warrantyFile),
          warrantySizeBytes: warrantyFile?.size ?? null,
          hasSerialPhoto: Boolean(serialFile),
        });

        let validatedBill;
        let validatedWarranty = null;
        let validatedSerial = null;
        try {
          validatedBill = validateUploadedBuffer(billFile, 'bill', true);
          if (warrantyFile) {
            validatedWarranty = validateUploadedBuffer(warrantyFile, 'warranty', true);
          }
          if (serialFile) {
            validatedSerial = validateUploadedBuffer(serialFile, 'serialPhoto', false);
          }
        } catch (validationError) {
          const message =
            validationError instanceof Error ? validationError.message : 'Invalid upload.';
          const statusCode = message.includes('maximum size') ? 413 : 400;
          res.status(statusCode).json({ detail: message });
          return;
        }

        // Extract selectable text from PDF bills as well so large digital bill PDFs work seamlessly
        let billText: string | null = null;
        if (validatedBill.mimeType === 'application/pdf') {
          billText = await extractSelectablePdfText(validatedBill.buffer);
        }

        let warrantyText: string | null = null;
        let warrantyTextSource: WarrantyTextSource = 'none';

        if (validatedWarranty) {
          if (validatedWarranty.mimeType === 'application/pdf') {
            const selectableText = await extractSelectablePdfText(validatedWarranty.buffer);
            if (selectableText) {
              warrantyText = selectableText;
              warrantyTextSource = 'pdf_text';
            } else {
              const transcribed = await transcribeWarrantyDocument(validatedWarranty);
              warrantyText = transcribed.warrantyText || null;
              warrantyTextSource = warrantyText ? 'transcribed' : 'none';
            }
          } else {
            const transcribed = await transcribeWarrantyDocument(validatedWarranty);
            warrantyText = transcribed.warrantyText || null;
            warrantyTextSource = warrantyText ? 'transcribed' : 'none';
          }
        }

        const { raw, modelUsed } = await extractDocumentFields({
          billUpload: validatedBill,
          billText,
          warrantyUpload: validatedWarranty,
          serialUpload: validatedSerial,
          warrantyText,
          warrantyTextSource,
        });

        const result = buildValidatedExtractionResponse({
          raw,
          warrantyText,
          warrantyTextSource,
          hasSerialPhoto: Boolean(validatedSerial),
          modelUsed,
        });

        res.status(200).json(result);
      } catch (error) {
        logServerError('previewApi.extract', error);
        const mapped = mapExtractionError(error);
        res.status(mapped.status).json({ detail: mapped.detail });
      }
    });
  });

  return router;
}

/**
 * Vite plugin attaching the `/api` preview middleware during dev server runs.
 *
 * @returns Vite Plugin definition.
 */
export function billBuddyPreviewApiPlugin(): Plugin {
  return {
    name: 'billbuddy-preview-api-plugin',
    configureServer(server) {
      const apiApp = express();
      apiApp.use('/api', createPreviewApiRouter());
      server.middlewares.use(apiApp);
    },
  };
}
