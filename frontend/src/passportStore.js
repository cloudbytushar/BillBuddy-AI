/**
 * =============================================================================
 * BillBuddy AI — Firestore Warranty Passport Storage & Serial Registry Module
 * =============================================================================
 * Feature Overview:
 *   Persists confirmed Digital Warranty Passports, compressed photo proofs
 *   (< 600 KB), and normalized brand + serial duplicate checks directly from
 *   the client-side Firebase Firestore SDK (never Admin SDK, never Firebase
 *   Storage). Enforces every volumetric and schema constraint declared in
 *   `firebase-blueprint.json` and `firestore.rules`.
 *
 * Use Cases:
 *   1. Passport Creation: Runs a serial uniqueness transaction (`serials/{key}`
 *      when a serial exists), saves `passports/{passportId}` FIRST, and then
 *      saves compressed image files under `passports/{passportId}/files/{id}`.
 *   2. Passport Detail Lookup: Loads a single passport + its attached photos
 *      for `/p/:passportId` after owner sign-in.
 *   3. My Passports List: Queries owner-scoped passports (`where ownerUid == uid`,
 *      bounded with `limit(50)`) so owners can revisit any saved product & QR.
 * =============================================================================
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { calculateWarrantyFactsIst, parseIsoCalendarDate } from './dates.js';
import { OperationType, db, handleFirestoreError } from './firebase.js';
import { logClientCall, logClientError } from './logger.js';

const MAX_FIRESTORE_FILE_DATAURL_LEN = 800000; // Strictly under 820,000 rule limit (~600 KB binary)

/**
 * Generate a cryptographically random URL-safe passport ID (also the QR token).
 * Matches Firestore rule pattern `^[a-zA-Z0-9_\-]+$`.
 *
 * @returns {string} 24-character random ID prefixed with `bb_`.
 */
export function generatePassportId() {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(21);
  crypto.getRandomValues(bytes);
  let token = 'bb_';
  for (let i = 0; i < bytes.length; i += 1) {
    token += alphabet[bytes[i] % alphabet.length];
  }
  return token;
}

/**
 * Normalize a serial number by removing separators/whitespace and uppercasing.
 *
 * @param {string | null | undefined} serial
 * @returns {string | null}
 */
function normalizeAlnum(serial) {
  if (!serial || typeof serial !== 'string') return null;
  const cleaned = serial.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return cleaned || null;
}

/**
 * Build the normalized `brand_serial` Firestore document key for duplicate detection.
 * Returns null if no serial is available (so serial check is skipped per spec).
 *
 * @param {string | null | undefined} brand
 * @param {string | null | undefined} serial
 * @returns {string | null}
 */
export function buildNormalizedSerialKey(brand, serial) {
  const normSerial = normalizeAlnum(serial);
  if (!normSerial) return null;
  const normBrand = normalizeAlnum(brand) || 'UNKNOWN';
  return `${normBrand}_${normSerial}`.slice(0, 120);
}

/**
 * Clean and truncate optional string fields strictly to blueprint max lengths.
 *
 * @param {unknown} value
 * @param {number} maxLen
 * @returns {string | null}
 */
function cleanString(value, maxLen) {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed || trimmed.toLowerCase() === 'unknown') return null;
  return trimmed.slice(0, maxLen);
}

/**
 * Clean optional non-negative integer fields (warrantyMonths / returnDays).
 *
 * @param {unknown} value
 * @returns {number | null}
 */
function cleanInt(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1200) return null;
  return parsed;
}

/**
 * Convert a compressed browser image File to a base64 Data URL for Firestore storage.
 *
 * @param {File} file
 * @returns {Promise<string>}
 */
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not encode image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file for storage.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Sanitize extracted clauses to stay strictly within Firestore rules bounds.
 *
 * @param {unknown} clauses
 * @returns {Array<{ type: string, quote: string, section: string | null }>}
 */
function sanitizeClauses(clauses) {
  if (!Array.isArray(clauses)) return [];
  const validTypes = new Set(['covered', 'excluded', 'condition']);
  return clauses
    .filter((item) => item && typeof item === 'object' && validTypes.has(item.type) && typeof item.quote === 'string' && item.quote.trim())
    .slice(0, 60)
    .map((item) => ({
      type: item.type,
      quote: item.quote.trim().slice(0, 2000),
      section: cleanString(item.section, 120),
    }));
}

/**
 * Save a confirmed Digital Warranty Passport to Firestore:
 *   1. If a serial exists, run a Firestore transaction against `serials/{brand_serial}`
 *      to detect duplicates or register ownership.
 *   2. Save `passports/{passportId}` FIRST with serverTimestamp().
 *   3. Save compressed image attachments (< 600 KB) into `passports/{passportId}/files/{fileId}`.
 *
 * @param {{
 *   ownerUid: string,
 *   editedFields: Record<string, any>,
 *   extractionResult: Record<string, any>,
 *   filesState?: { bill?: any, warranty?: any, serialPhoto?: any }
 * }} params
 * @returns {Promise<{ passportId: string, duplicateSerial: boolean, savedPhotosCount: number }>}
 */
export async function createPassportInFirestore({
  ownerUid,
  editedFields,
  extractionResult,
  filesState = {},
}) {
  logClientCall('createPassportInFirestore', {
    ownerUid,
    hasBillFile: Boolean(filesState?.bill?.file),
    hasWarrantyFile: Boolean(filesState?.warranty?.file),
    hasSerialPhotoFile: Boolean(filesState?.serialPhoto?.file),
  });

  if (!ownerUid) {
    throw new Error('Please sign in with Google before creating a warranty passport.');
  }

  const productName = cleanString(editedFields.productName, 250);
  const brand = cleanString(editedFields.brand, 120);
  const modelNumber = cleanString(editedFields.modelNumber, 120);
  const serialNumber = cleanString(editedFields.serialNumber, 120);
  const serialFromPhoto = cleanString(editedFields.serialFromPhoto, 120);
  const sellerName = cleanString(editedFields.sellerName, 200);
  const invoiceNumber = cleanString(editedFields.invoiceNumber, 120);

  const rawDate = cleanString(editedFields.purchaseDate, 10);
  const purchaseDate = parseIsoCalendarDate(rawDate) ? rawDate : null;
  const warrantyMonths = cleanInt(editedFields.warrantyMonths);
  const returnDays = cleanInt(editedFields.returnDays);

  // Recalculate IST expiry & returnBy strictly in code using the confirmed fields
  const timeline = calculateWarrantyFactsIst(purchaseDate, warrantyMonths, returnDays);

  const normBillSerial = normalizeAlnum(serialNumber);
  const normPhotoSerial = normalizeAlnum(serialFromPhoto);
  const serialMismatch = Boolean(
    normBillSerial && normPhotoSerial && normBillSerial !== normPhotoSerial,
  );

  // Step A: Duplicate serial check in a Firestore transaction (skip if no serial)
  const primarySerial = serialFromPhoto || serialNumber;
  const serialKey = buildNormalizedSerialKey(brand, primarySerial);
  let duplicateSerial = false;

  if (serialKey) {
    const serialPath = `serials/${serialKey}`;
    try {
      duplicateSerial = await runTransaction(db, async (tx) => {
        const serialRef = doc(db, 'serials', serialKey);
        const existingSnap = await tx.get(serialRef);
        if (existingSnap.exists()) {
          return true;
        }
        tx.set(serialRef, {
          ownerUid,
          createdAt: serverTimestamp(),
        });
        return false;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, serialPath);
    }
  }

  // Step B: Save the passport document FIRST
  const passportId = generatePassportId();
  const passportPath = `passports/${passportId}`;

  const rawWarrantyText = cleanString(extractionResult?.warrantyText, 100000);
  const rawSource = extractionResult?.warrantyTextSource;
  const warrantyTextSource =
    rawSource === 'pdf_text' || rawSource === 'transcribed' ? rawSource : 'none';

  const uncertainFields = Array.isArray(extractionResult?.uncertainFields)
    ? extractionResult.uncertainFields
        .filter((f) => typeof f === 'string')
        .slice(0, 20)
    : [];

  const passportPayload = {
    ownerUid,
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
    warrantyText: rawWarrantyText,
    warrantyTextSource,
    clauses: sanitizeClauses(extractionResult?.clauses),
    warrantyExpiry: timeline.warrantyExpiry,
    returnBy: timeline.returnBy,
    duplicateSerial,
    serialMismatch,
    uncertainFields,
    claimStatus: 'none',
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'passports', passportId), passportPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, passportPath);
  }

  // Step C: Save compressed image files (< 600 KB) under passports/{passportId}/files/{fileId}
  let savedPhotosCount = 0;
  const slots = [
    { kind: 'bill', entry: filesState?.bill },
    { kind: 'warranty', entry: filesState?.warranty },
    { kind: 'serialPhoto', entry: filesState?.serialPhoto },
  ];

  for (const slot of slots) {
    const file = slot.entry?.file;
    if (!file || slot.entry?.isPdf || file.type === 'application/pdf') {
      continue;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      if (dataUrl.length > MAX_FIRESTORE_FILE_DATAURL_LEN) {
        logClientCall('createPassportInFirestore.skipOversizedImage', {
          kind: slot.kind,
          dataUrlLength: dataUrl.length,
        });
        continue;
      }
      const fileId = `${slot.kind}_photo`;
      const filePath = `passports/${passportId}/files/${fileId}`;
      await setDoc(doc(db, 'passports', passportId, 'files', fileId), {
        kind: slot.kind,
        mimeType: (file.type || 'image/jpeg').slice(0, 64),
        fileName: (file.name || `${slot.kind}.jpg`).slice(0, 255),
        dataUrl,
        createdAt: serverTimestamp(),
      });
      savedPhotosCount += 1;
      logClientCall('createPassportInFirestore.savedFile', {
        passportId,
        filePath,
        kind: slot.kind,
        dataUrlLength: dataUrl.length,
      });
    } catch (error) {
      logClientError('createPassportInFirestore.saveFile', error);
      // Do not fail passport creation if an individual optional photo write fails
    }
  }

  logClientCall('createPassportInFirestore.success', {
    passportId,
    duplicateSerial,
    savedPhotosCount,
  });

  return {
    passportId,
    duplicateSerial,
    savedPhotosCount,
  };
}

/**
 * Load a single Digital Warranty Passport and its attached photos by passportId.
 *
 * @param {string} passportId - Passport document ID from `/p/:passportId`.
 * @returns {Promise<{ passport: Record<string, any>, files: Array<Record<string, any>> } | null>}
 */
export async function loadPassportById(passportId) {
  logClientCall('loadPassportById', { passportId });
  const passportPath = `passports/${passportId}`;

  let passportSnap;
  try {
    passportSnap = await getDoc(doc(db, 'passports', passportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, passportPath);
  }

  if (!passportSnap.exists()) {
    return null;
  }

  let files = [];
  const filesPath = `passports/${passportId}/files`;
  try {
    const filesSnap = await getDocs(
      query(collection(db, 'passports', passportId, 'files'), limit(10)),
    );
    files = filesSnap.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, filesPath);
  }

  return {
    passport: {
      id: passportSnap.id,
      ...passportSnap.data(),
    },
    files,
  };
}

/**
 * List up to 50 Digital Warranty Passports owned by the currently signed-in user.
 *
 * @param {string} ownerUid - Authenticated Firebase user UID.
 * @returns {Promise<Array<Record<string, any>>>} Owner's passports sorted newest-first.
 */
export async function listOwnerPassports(ownerUid) {
  logClientCall('listOwnerPassports', { ownerUid });
  if (!ownerUid) return [];
  const collectionPath = 'passports';

  try {
    const q = query(
      collection(db, collectionPath),
      where('ownerUid', '==', ownerUid),
      limit(50),
    );
    const snapshot = await getDocs(q);
    const items = snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
    }));

    items.sort((a, b) => {
      const msA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
      const msB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
      return msB - msA;
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }
}
