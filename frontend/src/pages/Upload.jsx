/**
 * =============================================================================
 * BillBuddy AI — Upload Documents Screen (Step 1 of 4: Capture)
 * =============================================================================
 * Feature Overview:
 *   Provides a clean, consumer-friendly upload experience inspired by modern
 *   shopping apps with clear icon tiles and simple actions for:
 *     1. Purchase Bill / Invoice (Required — Photo up to 4 MB or PDF up to 20 MB)
 *     2. Warranty Document (Optional — Photo up to 4 MB or PDF up to 20 MB)
 *     3. Serial Number Photo (Optional — Photo up to 4 MB)
 *   Automatically compresses camera photos in the browser and submits them to
 *   `POST /api/extract` with the verified Firebase Bearer ID token.
 *
 * Use Cases:
 *   1. Mobile Camera Capture: Opens rear camera directly via `capture="environment"`.
 *   2. Large PDF & File Upload: Supports digital bills and warranty handbooks
 *      up to 20 MB with clean preview thumbnails and one-tap removal.
 *   3. Friendly Error Recovery: Surfaces clear banners with a one-tap Retry button.
 * =============================================================================
 */

import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  ReceiptText,
  ScanBarcode,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload as UploadIcon,
  UserCircle2,
} from 'lucide-react';
import { extractBillDocuments } from '../api.js';
import { FRONTEND_CONFIG } from '../config.js';
import { signInWithGoogle } from '../firebase.js';
import { formatFileSize, prepareUploadFile } from '../imageCompress.js';
import { logClientCall, logClientError } from '../logger.js';

/**
 * Render a friendly tinted icon tile matching each upload slot type.
 *
 * @param {'bill' | 'warranty' | 'serialPhoto'} slotKey
 * @returns {React.ReactElement}
 */
function renderSlotIconTile(slotKey) {
  if (slotKey === 'bill') {
    return (
      <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
        <ReceiptText className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
      </div>
    );
  }
  if (slotKey === 'warranty') {
    return (
      <div className="w-10 h-10 rounded-xl bg-[#ECFEFF] text-[#0E7490] flex items-center justify-center shrink-0">
        <ShieldCheck className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
      </div>
    );
  }
  return (
    <div className="w-10 h-10 rounded-xl bg-[#FFFBEB] text-[#B45309] flex items-center justify-center shrink-0">
      <ScanBarcode className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
    </div>
  );
}

/**
 * Reusable consumer-friendly document upload card for bill, warranty, or serial slots.
 *
 * @param {object} props
 * @returns {React.ReactElement}
 */
function UploadSlotCard({
  slotKey,
  title,
  hint,
  required,
  acceptChoose,
  allowPdf,
  fileEntry,
  processing,
  disabled,
  onSelectFile,
  onRemoveFile,
}) {
  const cameraInputRef = useRef(null);
  const fileInputRef = useRef(null);

  /**
   * Handle native input file selection and reset input so re-uploads work.
   *
   * @param {React.ChangeEvent<HTMLInputElement>} event
   */
  function handleInputChange(event) {
    const selected = event.target.files?.[0] || null;
    event.target.value = '';
    if (selected) {
      onSelectFile(slotKey, selected, allowPdf);
    }
  }

  return (
    <article className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col gap-3.5 shadow-2xs">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {renderSlotIconTile(slotKey)}
          <div className="min-w-0">
            <h2 className="font-title text-[15px] font-bold text-[#0F172A] truncate">
              {title}
            </h2>
            <p className="text-[12px] text-[#64748B] truncate">{hint}</p>
          </div>
        </div>
        <span
          className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg shrink-0 ${
            required
              ? 'bg-[#EFF6FF] text-[#1D4ED8]'
              : 'bg-[#F1F5F9] text-[#64748B]'
          }`}
        >
          {required ? 'Required' : 'Optional'}
        </span>
      </header>

      {/* Hidden File Inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleInputChange}
        className="hidden"
        aria-label={`Capture ${title} with camera`}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept={acceptChoose}
        onChange={handleInputChange}
        className="hidden"
        aria-label={`Upload ${title} file`}
      />

      {processing ? (
        <div className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[13px] text-[#475569]">
          <Loader2 className="w-4 h-4 text-[#1D4ED8] animate-spin shrink-0" aria-hidden="true" />
          <span>Preparing file...</span>
        </div>
      ) : fileEntry ? (
        <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1]">
          <div className="flex items-center gap-3 min-w-0">
            {fileEntry.isPdf ? (
              <div className="w-12 h-12 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex flex-col items-center justify-center shrink-0">
                <FileText className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
                <span className="text-[9px] font-bold tracking-wide">PDF</span>
              </div>
            ) : fileEntry.previewUrl ? (
              <img
                src={fileEntry.previewUrl}
                alt={`${title} preview`}
                className="w-12 h-12 object-cover rounded-xl border border-[#CBD5E1] shrink-0 bg-white"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-white border border-[#E2E8F0] flex items-center justify-center text-[#64748B] shrink-0">
                <ImageIcon className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
              </div>
            )}

            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#0F172A] truncate">
                {fileEntry.file.name}
              </p>
              <p className="inline-flex items-center gap-1 text-[12px] text-[#15803D] font-medium tabular-nums">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
                <span>{formatFileSize(fileEntry.compressedSizeBytes)} · Ready</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onRemoveFile(slotKey)}
            aria-label={`Remove ${title}`}
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEE2E2] transition-colors shrink-0 disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] text-[13px] font-semibold hover:bg-[#F1F5F9] active:scale-[0.99] transition-all whitespace-nowrap disabled:opacity-50"
          >
            <Camera className="w-4 h-4 text-[#1D4ED8]" strokeWidth={2.2} aria-hidden="true" />
            <span>Camera</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-xl bg-white text-[#0F172A] border border-[#CBD5E1] text-[13px] font-semibold hover:bg-[#F8FAFC] active:scale-[0.99] transition-all whitespace-nowrap disabled:opacity-50"
          >
            <UploadIcon className="w-4 h-4 text-[#475569]" strokeWidth={2.2} aria-hidden="true" />
            <span>Upload</span>
          </button>
        </div>
      )}
    </article>
  );
}

/**
 * Upload Documents screen handling file selection, browser image compression,
 * authentication checks, and live Gemini extraction via POST /api/extract.
 *
 * @param {object} props
 * @returns {React.ReactElement}
 */
export default function Upload({
  user,
  authReady,
  filesState,
  onFilesChange,
  onBackHome,
  onExtractionComplete,
}) {
  const [processingSlot, setProcessingSlot] = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  /**
   * Compress and validate a chosen file for one of the three document slots.
   *
   * @param {'bill' | 'warranty' | 'serialPhoto'} slotKey
   * @param {File} rawFile
   * @param {boolean} allowPdf
   */
  async function handleSelectFile(slotKey, rawFile, allowPdf) {
    logClientCall('Upload.handleSelectFile', {
      slotKey,
      fileName: rawFile.name,
      sizeBytes: rawFile.size,
      allowPdf,
    });
    setErrorMessage(null);
    setProcessingSlot(slotKey);
    try {
      const prepared = await prepareUploadFile(rawFile, {
        allowPdf,
        slotName: slotKey,
      });

      const previous = filesState[slotKey];
      if (previous?.previewUrl) {
        URL.revokeObjectURL(previous.previewUrl);
      }

      onFilesChange({
        ...filesState,
        [slotKey]: prepared,
      });
    } catch (error) {
      logClientError('Upload.handleSelectFile', error);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : `Could not prepare this file. Max ${FRONTEND_CONFIG.upload.maxImageSizeMb} MB for photos or ${FRONTEND_CONFIG.upload.maxPdfSizeMb} MB for PDFs.`,
      );
    } finally {
      setProcessingSlot(null);
    }
  }

  /**
   * Remove an uploaded file from its slot and clean up its object URL.
   *
   * @param {'bill' | 'warranty' | 'serialPhoto'} slotKey
   */
  function handleRemoveFile(slotKey) {
    logClientCall('Upload.handleRemoveFile', { slotKey });
    const existing = filesState[slotKey];
    if (existing?.previewUrl) {
      URL.revokeObjectURL(existing.previewUrl);
    }
    onFilesChange({
      ...filesState,
      [slotKey]: null,
    });
    setErrorMessage(null);
  }

  /**
   * Sign in with Google directly from the Upload page if the user is signed out.
   */
  async function handleSignIn() {
    logClientCall('Upload.handleSignIn');
    setErrorMessage(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      logClientError('Upload.handleSignIn', error);
      setErrorMessage(error instanceof Error ? error.message : 'Google sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  /**
   * Submit attached documents to POST /api/extract and route to the Review page.
   */
  async function handleExtract() {
    logClientCall('Upload.handleExtract', {
      hasBill: Boolean(filesState.bill),
      hasWarranty: Boolean(filesState.warranty),
      hasSerialPhoto: Boolean(filesState.serialPhoto),
      signedIn: Boolean(user),
    });

    if (!user) {
      setErrorMessage('Please sign in with Google first.');
      return;
    }

    if (!filesState.bill?.file) {
      setErrorMessage('Please attach your Purchase Bill first.');
      return;
    }

    setErrorMessage(null);
    setExtracting(true);
    try {
      const result = await extractBillDocuments({
        bill: filesState.bill.file,
        warranty: filesState.warranty?.file || null,
        serialPhoto: filesState.serialPhoto?.file || null,
      });
      onExtractionComplete(result);
    } catch (error) {
      logClientError('Upload.handleExtract', error);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not read the uploaded documents. Please check clarity and try again.',
      );
    } finally {
      setExtracting(false);
    }
  }

  const canSubmit = Boolean(filesState.bill?.file) && Boolean(user) && !extracting && !processingSlot;

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] flex flex-col">
      {/* Clean Top Bar */}
      <header className="w-full bg-white border-b border-[#E2E8F0]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              aria-label="Back to Home"
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] hover:bg-[#F1F5F9] transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" strokeWidth={2.2} aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="font-headline text-[16px] font-bold text-[#0F172A] truncate">
                Upload Documents
              </h1>
              <p className="text-[12px] text-[#64748B] truncate">Step 1 of 4 · Capture</p>
            </div>
          </div>

          {!user && authReady && (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authBusy}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white text-[#0F172A] border border-[#CBD5E1] text-[12px] font-semibold hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
            >
              <UserCircle2 className="w-4 h-4 text-[#1D4ED8]" strokeWidth={2} aria-hidden="true" />
              <span>{authBusy ? 'Signing in...' : 'Sign in'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 flex flex-col gap-4">
        {/* Sign-in Prompt */}
        {authReady && !user && (
          <div
            role="region"
            aria-label="Sign in required"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#FFFBEB] text-[#78350F] border border-[#FCD34D]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="font-title text-[14px] font-bold">Sign in to continue</h2>
                <p className="text-[12px] text-[#92400E] truncate">
                  Sign in with Google before extracting your bill
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authBusy}
              className="shrink-0 min-h-[40px] px-4 py-2 rounded-xl bg-[#1D4ED8] text-white text-[13px] font-semibold hover:bg-[#1E40AF] whitespace-nowrap"
            >
              {authBusy ? 'Signing in...' : 'Sign in with Google'}
            </button>
          </div>
        )}

        {/* Friendly Error Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 p-4 rounded-2xl bg-[#FEF2F2] text-[#7F1D1D] border border-[#FCA5A5]"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#DC2626]" strokeWidth={2} aria-hidden="true" />
              <div className="flex flex-col gap-0.5 min-w-0">
                <h2 className="font-title text-[14px] font-bold">Could not extract</h2>
                <p className="text-[12.5px] leading-[1.45]">{errorMessage}</p>
              </div>
            </div>
            {filesState.bill?.file && user && (
              <button
                type="button"
                onClick={handleExtract}
                disabled={extracting}
                className="shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#DC2626] text-white text-[12px] font-semibold hover:opacity-90 whitespace-nowrap"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Loading Banner */}
        {extracting && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 p-4 rounded-2xl bg-[#EFF6FF] text-[#1E3A8A] border border-[#93C5FD]"
          >
            <Loader2 className="w-5 h-5 shrink-0 text-[#1D4ED8] animate-spin" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="font-title text-[14px] font-bold">Reading your documents...</h2>
              <p className="text-[12px] text-[#1E40AF] truncate">
                Extracting product facts and warranty clauses
              </p>
            </div>
          </div>
        )}

        {/* Document Upload Cards */}
        <div className="flex flex-col gap-3">
          <UploadSlotCard
            slotKey="bill"
            title="Purchase Bill / Invoice"
            hint={`Photo (${FRONTEND_CONFIG.upload.maxImageSizeMb} MB) or PDF (${FRONTEND_CONFIG.upload.maxPdfSizeMb} MB)`}
            required
            acceptChoose="image/*,application/pdf"
            allowPdf
            fileEntry={filesState.bill}
            processing={processingSlot === 'bill'}
            disabled={extracting}
            onSelectFile={handleSelectFile}
            onRemoveFile={handleRemoveFile}
          />

          <UploadSlotCard
            slotKey="warranty"
            title="Warranty Document"
            hint={`Policy photo or PDF (up to ${FRONTEND_CONFIG.upload.maxPdfSizeMb} MB)`}
            required={false}
            acceptChoose="image/*,application/pdf"
            allowPdf
            fileEntry={filesState.warranty}
            processing={processingSlot === 'warranty'}
            disabled={extracting}
            onSelectFile={handleSelectFile}
            onRemoveFile={handleRemoveFile}
          />

          <UploadSlotCard
            slotKey="serialPhoto"
            title="Serial Number Photo"
            hint={`Product sticker photo (up to ${FRONTEND_CONFIG.upload.maxImageSizeMb} MB)`}
            required={false}
            acceptChoose="image/*"
            allowPdf={false}
            fileEntry={filesState.serialPhoto}
            processing={processingSlot === 'serialPhoto'}
            disabled={extracting}
            onSelectFile={handleSelectFile}
            onRemoveFile={handleRemoveFile}
          />
        </div>

        {/* Simple Helper Note */}
        <p className="text-[12px] text-[#64748B] text-center">
          Photos compress automatically · PDFs up to {FRONTEND_CONFIG.upload.maxPdfSizeMb} MB supported
        </p>

        {/* Primary Action */}
        <div className="pt-1 pb-6">
          <button
            type="button"
            onClick={handleExtract}
            disabled={!canSubmit}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[50px] px-5 py-3 rounded-xl bg-[#1D4ED8] text-white text-[15px] font-semibold hover:bg-[#1E40AF] active:scale-[0.99] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {extracting ? (
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-5 h-5" strokeWidth={2.2} aria-hidden="true" />
            )}
            <span>{extracting ? 'Analyzing documents...' : 'Extract Details'}</span>
          </button>
        </div>
      </main>
    </div>
  );
}
