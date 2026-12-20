/**
 * =============================================================================
 * BillBuddy AI — Preview Server Extraction Validation & PDF Text Module
 * =============================================================================
 * Feature Overview:
 *   Validates uploaded files (MIME type and 4 MB ceiling), extracts selectable
 *   PDF text via `unpdf`, normalizes/validates all Gemini extraction fields and
 *   dates, detects serial mismatches between bill and serial photo, filters
 *   warranty clause quotes against warrantyText, and computes IST dates.
 *
 * Use Cases:
 *   1. File Validation: Guarantees only supported images/PDFs under 4 MB reach
 *      Gemini.
 *   2. Selectable PDF Text Extraction: Uses `unpdf` on warranty PDFs before
 *      falling back to Gemini transcription (`warrantyTextSource = "transcribed"`).
 *   3. Deterministic Grounding: Enforces null + uncertainFields for missing
 *      data, serialMismatch comparison, and verbatim clause quote checking.
 * =============================================================================
 */

import { extractText, getDocumentProxy } from 'unpdf';
import { APP_CONFIG } from './config.ts';
import { calculateWarrantyFacts, parseIsoCalendarDate } from './dates.ts';
import { logFunctionCall, logServerError } from './logger.ts';

export type ClauseType = 'covered' | 'excluded' | 'condition';
export type WarrantyTextSource = 'pdf_text' | 'transcribed' | 'none';

export interface WarrantyClause {
  type: ClauseType;
  quote: string;
  section: string | null;
}

export interface RawGeminiExtraction {
  productName: string | null;
  brand: string | null;
  modelNumber: string | null;
  serialNumber: string | null;
  serialFromPhoto: string | null;
  sellerName: string | null;
  invoiceNumber: string | null;
  purchaseDate: string | null;
  warrantyMonths: number | null;
  returnDays: number | null;
  clauses: WarrantyClause[];
  uncertainFields: string[];
}

export interface ExtractionResponse extends RawGeminiExtraction {
  serialMismatch: boolean;
  warrantyText: string | null;
  warrantyTextSource: WarrantyTextSource;
  warrantyExpiry: string | null;
  returnBy: string | null;
  daysLeft: number | null;
  warrantyStatus: 'active' | 'expired' | 'unknown';
  todayIst: string;
  modelUsed: string;
}

export interface ValidatedUpload {
  fieldName: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  buffer: Buffer;
}

const PLACEHOLDER_STRINGS = new Set([
  'null',
  'none',
  'n/a',
  'na',
  'unknown',
  'not available',
  'not specified',
]);

/**
 * Infer and normalize MIME type from multipart mimetype and filename extension.
 *
 * @param mimetype Declared MIME type header.
 * @param filename Original uploaded filename.
 * @returns Normalized lowercased MIME type.
 */
function inferMimeType(mimetype: string | undefined, filename: string | undefined): string {
  const clean = (mimetype || '').split(';')[0].trim().toLowerCase();
  if (
    APP_CONFIG.allowedImageMimeTypes.has(clean) ||
    APP_CONFIG.allowedPdfMimeTypes.has(clean)
  ) {
    return clean === 'image/jpg' ? 'image/jpeg' : clean;
  }
  const lowerName = (filename || '').toLowerCase();
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.heic')) return 'image/heic';
  if (lowerName.endsWith('.heif')) return 'image/heif';
  return clean;
}

/**
 * Validate a single multer file upload against allowed MIME types and 4 MB limit.
 *
 * @param file Express.Multer.File payload.
 * @param fieldName Logical upload slot name.
 * @param allowPdf Whether PDF files are permitted in this slot.
 * @returns ValidatedUpload descriptor with raw buffer.
 */
export function validateUploadedBuffer(
  file: { originalname?: string; mimetype?: string; size?: number; buffer: Buffer },
  fieldName: string,
  allowPdf = true,
): ValidatedUpload {
  logFunctionCall('validateUploadedBuffer', {
    fieldName,
    filename: file.originalname,
    mimetype: file.mimetype,
    sizeBytes: file.buffer.byteLength,
    allowPdf,
  });

  const mimeType = inferMimeType(file.mimetype, file.originalname);
  const isImage = APP_CONFIG.allowedImageMimeTypes.has(mimeType);
  const isPdf = APP_CONFIG.allowedPdfMimeTypes.has(mimeType);

  if (!isImage && !(allowPdf && isPdf)) {
    const desc = allowPdf ? 'an image (JPEG, PNG, WebP) or PDF' : 'an image (JPEG, PNG, WebP)';
    throw new Error(`Unsupported file type for ${fieldName}. Please upload ${desc}.`);
  }

  if (file.buffer.byteLength === 0) {
    throw new Error(`The uploaded ${fieldName} file is empty.`);
  }

  const maxBytes = isPdf ? APP_CONFIG.maxPdfSizeBytes : APP_CONFIG.maxImageSizeBytes;
  const maxMb = isPdf ? APP_CONFIG.maxPdfSizeMb : APP_CONFIG.maxImageSizeMb;

  if (file.buffer.byteLength > maxBytes) {
    throw new Error(
      `The ${fieldName} ${isPdf ? 'PDF' : 'image'} exceeds the ${maxMb} MB maximum size limit.`,
    );
  }

  return {
    fieldName,
    filename: (file.originalname || `${fieldName}.bin`).slice(0, 180),
    mimeType,
    sizeBytes: file.buffer.byteLength,
    buffer: file.buffer,
  };
}

/**
 * Extract selectable plain text from a PDF buffer using `unpdf`.
 * Never logs the document contents.
 *
 * @param pdfBuffer Raw PDF binary bytes.
 * @returns Plain text string if selectable text meets minimum threshold, else null.
 */
export async function extractSelectablePdfText(pdfBuffer: Buffer): Promise<string | null> {
  logFunctionCall('extractSelectablePdfText', { byteLength: pdfBuffer.byteLength });
  try {
    // Pass an isolated copy so pdf.js never detaches the caller's original Buffer
    const isolatedBytes = new Uint8Array(
      pdfBuffer.buffer.slice(pdfBuffer.byteOffset, pdfBuffer.byteOffset + pdfBuffer.byteLength),
    );
    const pdf = await getDocumentProxy(isolatedBytes);
    const { totalPages, text } = await extractText(pdf, { mergePages: true });
    const combined = (typeof text === 'string' ? text : '').trim();
    const nonWsLength = combined.replace(/\s+/g, '').length;
    console.info(
      `[BillBuddy:INFO] PDF text inspection complete (pages=${totalPages}, nonWhitespaceChars=${nonWsLength})`,
    );
    return nonWsLength >= APP_CONFIG.minSelectablePdfTextChars ? combined : null;
  } catch (error) {
    logServerError('extractSelectablePdfText', error);
    return null;
  }
}

/**
 * Clean optional extracted strings and convert placeholders like "Unknown" to null.
 *
 * @param value Raw candidate value.
 * @returns Clean non-empty string or null.
 */
function cleanOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || PLACEHOLDER_STRINGS.has(trimmed.toLowerCase())) {
    return null;
  }
  return trimmed;
}

/**
 * Validate non-negative integer duration fields (warrantyMonths / returnDays).
 *
 * @param value Raw candidate numeric value.
 * @returns Valid non-negative integer or null.
 */
function cleanOptionalInt(value: unknown): number | null {
  if (typeof value === 'boolean' || value === null || value === undefined) return null;
  let numeric: number;
  if (typeof value === 'number') {
    numeric = value;
  } else if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    numeric = Number(value.trim());
  } else {
    return null;
  }
  if (!Number.isFinite(numeric)) return null;
  const rounded = Math.trunc(numeric);
  if (rounded !== numeric || rounded < 0 || rounded > 1200) return null;
  return rounded;
}

/**
 * Normalize text for case-insensitive, whitespace- and punctuation-typography-insensitive
 * verbatim quote grounding (smart quotes, dashes, and line breaks).
 *
 * @param text Quote or source warranty text.
 * @returns Lowercased single-spaced string.
 */
export function normalizeForQuoteMatch(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Normalize serial numbers by stripping punctuation/whitespace and uppercasing.
 *
 * @param serial Raw serial number string.
 * @returns Canonical alphanumeric serial string or null.
 */
export function normalizeSerial(serial: string | null): string | null {
  const clean = cleanOptionalString(serial);
  if (!clean) return null;
  const normalized = clean.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return normalized || null;
}

/**
 * Keep only valid, deduplicated clauses whose quotes appear verbatim in
 * warrantyText (ignoring case, newlines, and extra spaces) when warrantyText
 * is available.
 *
 * @param clauses Candidate clauses returned by Gemini.
 * @param warrantyText Extracted or transcribed warranty text, or null.
 * @returns Filtered WarrantyClause array.
 */
export function filterGroundedClauses(
  clauses: unknown,
  warrantyText: string | null,
): WarrantyClause[] {
  const list = Array.isArray(clauses) ? clauses : [];
  logFunctionCall('filterGroundedClauses', {
    candidateCount: list.length,
    hasWarrantyText: Boolean(warrantyText),
  });

  const normalizedSource = warrantyText ? normalizeForQuoteMatch(warrantyText) : '';
  const validTypes = new Set<ClauseType>(['covered', 'excluded', 'condition']);
  const seen = new Set<string>();
  const verified: WarrantyClause[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    const type = typeof candidate.type === 'string' ? candidate.type.trim().toLowerCase() : '';
    const quote = typeof candidate.quote === 'string' ? candidate.quote.trim() : '';
    if (!validTypes.has(type as ClauseType) || !quote) continue;

    const normQuote = normalizeForQuoteMatch(quote);
    if (!normQuote || seen.has(normQuote)) continue;

    if (normalizedSource && !normalizedSource.includes(normQuote)) {
      console.info('[BillBuddy:INFO] Dropped ungrounded clause quote not found in warrantyText');
      continue;
    }

    seen.add(normQuote);
    verified.push({
      type: type as ClauseType,
      quote,
      section: cleanOptionalString(candidate.section),
    });
  }

  return verified;
}

/**
 * Validate all extracted fields, enforce uncertainFields for missing values,
 * check bill-vs-photo serial mismatch, verify clause quotes, and calculate
 * deterministic IST warranty dates.
 *
 * @param params Raw extraction data and contextual flags.
 * @returns Complete ExtractionResponse payload.
 */
export function buildValidatedExtractionResponse(params: {
  raw: Record<string, unknown>;
  warrantyText: string | null;
  warrantyTextSource: WarrantyTextSource;
  hasSerialPhoto: boolean;
  modelUsed: string;
}): ExtractionResponse {
  logFunctionCall('buildValidatedExtractionResponse', {
    warrantyTextSource: params.warrantyTextSource,
    hasSerialPhoto: params.hasSerialPhoto,
    modelUsed: params.modelUsed,
  });

  const { raw, warrantyText, warrantyTextSource, hasSerialPhoto, modelUsed } = params;

  const productName = cleanOptionalString(raw.productName);
  const brand = cleanOptionalString(raw.brand);
  const modelNumber = cleanOptionalString(raw.modelNumber);
  const serialNumber = cleanOptionalString(raw.serialNumber);
  const serialFromPhoto = hasSerialPhoto ? cleanOptionalString(raw.serialFromPhoto) : null;
  const sellerName = cleanOptionalString(raw.sellerName);
  const invoiceNumber = cleanOptionalString(raw.invoiceNumber);

  const rawDate = cleanOptionalString(raw.purchaseDate);
  const isoDatePrefix = rawDate ? rawDate.split('T')[0].trim() : null;
  const purchaseDate = parseIsoCalendarDate(isoDatePrefix) ? isoDatePrefix : null;

  const warrantyMonths = cleanOptionalInt(raw.warrantyMonths);
  const returnDays = cleanOptionalInt(raw.returnDays);

  const fieldMap: Record<string, string | number | null> = {
    productName,
    brand,
    modelNumber,
    serialNumber,
    serialFromPhoto,
    sellerName,
    invoiceNumber,
    purchaseDate,
    warrantyMonths,
    returnDays,
  };

  const allowedNames = new Set<string>(APP_CONFIG.coreExtractionFields);
  const uncertainFields: string[] = [];

  if (Array.isArray(raw.uncertainFields)) {
    for (const item of raw.uncertainFields) {
      if (typeof item === 'string' && allowedNames.has(item) && !uncertainFields.includes(item)) {
        if (item === 'serialFromPhoto' && !hasSerialPhoto) continue;
        uncertainFields.push(item);
      }
    }
  }

  for (const fieldName of APP_CONFIG.coreExtractionFields) {
    if (fieldName === 'serialFromPhoto' && !hasSerialPhoto) continue;
    if (fieldMap[fieldName] === null && !uncertainFields.includes(fieldName)) {
      uncertainFields.push(fieldName);
    }
  }

  const normBillSerial = normalizeSerial(serialNumber);
  const normPhotoSerial = normalizeSerial(serialFromPhoto);
  const serialMismatch = Boolean(
    normBillSerial && normPhotoSerial && normBillSerial !== normPhotoSerial,
  );

  const clauses = filterGroundedClauses(raw.clauses, warrantyText);
  const timeline = calculateWarrantyFacts(purchaseDate, warrantyMonths, returnDays);

  return {
    productName,
    brand,
    modelNumber,
    serialNumber,
    serialFromPhoto,
    sellerName,
    invoiceNumber,
    purchaseDate,
    warrantyMonths,
    returnDays,
    clauses,
    uncertainFields,
    serialMismatch,
    warrantyText,
    warrantyTextSource,
    warrantyExpiry: timeline.warrantyExpiry,
    returnBy: timeline.returnBy,
    daysLeft: timeline.daysLeft,
    warrantyStatus: timeline.warrantyStatus,
    todayIst: timeline.todayIst,
    modelUsed,
  };
}
