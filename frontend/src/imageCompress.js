/**
 * =============================================================================
 * BillBuddy AI — Browser-Side Image Compression & File Validation Module
 * =============================================================================
 * Feature Overview:
 *   Validates selected or camera-captured files on the client (enforcing the
 *   4 MB max limit for images, 20 MB max limit for PDFs, and accepted image/PDF
 *   MIME types) and compresses camera photos in the browser using
 *   HTMLCanvasElement before upload.
 *
 * Use Cases:
 *   1. Mobile Camera Photo Compression: Shrinks multi-megapixel smartphone
 *      bill and serial label photos down to crisp, OCR-readable JPEGs under
 *      600 KB (and strictly under 4 MB) so uploads are fast over mobile data.
 *   2. PDF Pass-Through: Leaves PDF warranty policies and invoices untouched
 *      while validating their 20 MB ceiling so selectable PDF text stays intact
 *      for server-side pypdf/unpdf extraction.
 *   3. Preview Generation: Creates safe object URLs for image thumbnails and
 *      human-readable byte formatting for the upload cards.
 * =============================================================================
 */

import { FRONTEND_CONFIG } from './config.js';
import { logClientCall, logClientError } from './logger.js';

/**
 * Format a byte count into a concise human-readable label (e.g. "412 KB" or "1.4 MB").
 *
 * @param {number} bytes - File size in bytes.
 * @returns {string} Formatted file size string.
 */
export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Infer whether a File is a PDF document.
 *
 * @param {File} file - Browser File object.
 * @returns {boolean} True if MIME type or extension indicates PDF.
 */
export function isPdfFile(file) {
  if (!file) return false;
  return (
    file.type === 'application/pdf' ||
    (file.name || '').toLowerCase().endsWith('.pdf')
  );
}

/**
 * Load an image File into an HTMLImageElement for Canvas downscaling.
 *
 * @param {File} file - Image File object.
 * @returns {Promise<HTMLImageElement>} Loaded image element.
 */
function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the selected image file.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Export an HTMLCanvasElement to a JPEG Blob at the given quality.
 *
 * @param {HTMLCanvasElement} canvas - Rendered canvas.
 * @param {number} quality - JPEG quality factor between 0 and 1.
 * @returns {Promise<Blob>} Encoded JPEG Blob.
 */
function canvasToJpegBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Browser failed to compress image.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

/**
 * Validate and, when the input is an image, compress it in the browser so it
 * remains legible for Gemini extraction while staying well under 4 MB.
 *
 * @param {File} file - User-selected or camera-captured File.
 * @param {{ allowPdf?: boolean, slotName?: string }} [options={}] - Validation rules.
 * @returns {Promise<{ file: File, previewUrl: string | null, isPdf: boolean, originalSizeBytes: number, compressedSizeBytes: number }>}
 */
export async function prepareUploadFile(file, options = {}) {
  const { allowPdf = true, slotName = 'document' } = options;
  logClientCall('prepareUploadFile', {
    slotName,
    allowPdf,
    fileName: file?.name,
    mimeType: file?.type,
    sizeBytes: file?.size,
  });

  if (!file) {
    throw new Error(`No file was selected for ${slotName}.`);
  }

  const pdf = isPdfFile(file);
  const allowedList = allowPdf
    ? FRONTEND_CONFIG.upload.acceptedBillAndWarrantyMimeTypes
    : FRONTEND_CONFIG.upload.acceptedSerialPhotoMimeTypes;

  const mimeLower = (file.type || '').toLowerCase();
  const isAllowedByMime = mimeLower ? allowedList.includes(mimeLower) : false;
  const isImageByExt = /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '');

  if (pdf && !allowPdf) {
    throw new Error('Serial Number Photo must be an image (JPEG, PNG, or WebP), not a PDF.');
  }

  if (!pdf && !isAllowedByMime && !isImageByExt) {
    const allowedText = allowPdf ? 'an image (JPEG, PNG, WebP) or PDF' : 'an image (JPEG, PNG, WebP)';
    throw new Error(`Unsupported file format for ${slotName}. Please upload ${allowedText}.`);
  }

  const maxImageBytes = FRONTEND_CONFIG.upload.maxImageSizeBytes;
  const maxPdfBytes = FRONTEND_CONFIG.upload.maxPdfSizeBytes;

  if (pdf) {
    if (file.size === 0) {
      throw new Error(`The selected ${slotName} PDF is empty.`);
    }
    if (file.size > maxPdfBytes) {
      throw new Error(
        `This PDF is ${formatFileSize(file.size)}. Maximum allowed PDF size is ${FRONTEND_CONFIG.upload.maxPdfSizeMb} MB.`,
      );
    }
    return {
      file,
      previewUrl: null,
      isPdf: true,
      originalSizeBytes: file.size,
      compressedSizeBytes: file.size,
    };
  }

  // Image path: compress in browser via Canvas
  const { maxDimensionPx, initialQuality, minQuality, targetMaxBytes } =
    FRONTEND_CONFIG.upload.compression;

  try {
    const img = await loadImageElement(file);
    const scale = Math.min(1, maxDimensionPx / Math.max(img.width, img.height, 1));
    const targetWidth = Math.max(1, Math.round(img.width * scale));
    const targetHeight = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable in this browser.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let quality = initialQuality;
    let blob = await canvasToJpegBlob(canvas, quality);

    while (blob.size > targetMaxBytes && quality > minQuality) {
      quality = Math.max(minQuality, Number((quality - 0.1).toFixed(2)));
      blob = await canvasToJpegBlob(canvas, quality);
    }

    // If original image was already smaller than re-encoded JPEG and within limit, keep original
    let finalFile;
    if (blob.size >= file.size && file.size <= maxImageBytes && (mimeLower === 'image/jpeg' || mimeLower === 'image/png' || mimeLower === 'image/webp')) {
      finalFile = file;
    } else {
      const baseName = (file.name || `${slotName}`).replace(/\.[^/.]+$/, '');
      finalFile = new File([blob], `${baseName}.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      });
    }

    if (finalFile.size > maxImageBytes) {
      throw new Error(
        `Compressed image is still ${formatFileSize(finalFile.size)}. Please choose an image under ${FRONTEND_CONFIG.upload.maxImageSizeMb} MB.`,
      );
    }

    const previewUrl = URL.createObjectURL(finalFile);
    logClientCall('prepareUploadFile.compressed', {
      slotName,
      originalSizeBytes: file.size,
      compressedSizeBytes: finalFile.size,
      dimensions: `${targetWidth}x${targetHeight}`,
    });

    return {
      file: finalFile,
      previewUrl,
      isPdf: false,
      originalSizeBytes: file.size,
      compressedSizeBytes: finalFile.size,
    };
  } catch (error) {
    logClientError('prepareUploadFile', error);
    // If browser cannot decode HEIC/HEIF on Canvas, pass through only if <= 4 MB
    if (file.size <= maxImageBytes && isAllowedByMime) {
      return {
        file,
        previewUrl: null,
        isPdf: false,
        originalSizeBytes: file.size,
        compressedSizeBytes: file.size,
      };
    }
    throw error instanceof Error
      ? error
      : new Error('Could not process the selected image. Please try another photo.');
  }
}
