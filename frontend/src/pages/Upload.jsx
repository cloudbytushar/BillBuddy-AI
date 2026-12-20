/**
 * =============================================================================
 * BillBuddy AI — Upload Documents Screen (Restyled to Reference Design)
 * =============================================================================
 * Feature Overview:
 *   Matches the Upload screenshot layout: global top header, centered white
 *   elevated container card, segmented "STEP 1 OF 4" progress bar, dashed
 *   upload drop-zone cards (teal required card + soft neutral optional cards),
 *   "Choose image or PDF" and "Take photo" outlined action buttons, and a
 *   shimmer skeleton loader while Gemini extracts document details. Preserves
 *   all existing compression, validation, auth, and `/api/extract` logic.
 *
 * Use Cases:
 *   1. Mobile-First Capture: 44px+ buttons stack cleanly on 360px screens and
 *      align side-by-side on tablet/desktop.
 *   2. Calm Working State: Displays `<ExtractionSkeleton />` while Gemini
 *      processes receipts, warranty PDFs (up to 20 MB), and serial photos.
 * =============================================================================
 */

import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  ReceiptText,
  ScanBarcode,
  ShieldCheck,
  Trash2,
  Upload as UploadIcon,
} from 'lucide-react';
import { extractBillDocuments } from '../api.js';
import AppHeader from '../components/AppHeader.jsx';
import { ICON_STROKE } from '../components/BillBuddyLogo.jsx';
import ExtractionSkeleton from '../components/ExtractionSkeleton.jsx';
import StepProgressBar from '../components/StepProgressBar.jsx';
import { FRONTEND_CONFIG } from '../config.js';
import { signInWithGoogle } from '../firebase.js';
import { formatFileSize, prepareUploadFile } from '../imageCompress.js';
import { logClientCall, logClientError } from '../logger.js';

/**
 * Resolve token-based visual styling for each upload slot icon tile.
 *
 * @param {'bill' | 'warranty' | 'serialPhoto'} slotKey
 * @returns {{ Icon: React.ComponentType<any>, tileClass: string }}
 */
function getSlotVisual(slotKey) {
  if (slotKey === 'bill') {
    return {
      Icon: ReceiptText,
      tileClass: 'bg-primary-soft text-primary',
    };
  }
  if (slotKey === 'warranty') {
    return {
      Icon: ShieldCheck,
      tileClass: 'bg-accent-soft text-accent-text',
    };
  }
  return {
    Icon: ScanBarcode,
    tileClass: 'bg-surface-muted text-ink-secondary',
  };
}

/**
 * Dashed document upload card matching the reference Upload screenshot.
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
  const { Icon: SlotIcon, tileClass } = getSlotVisual(slotKey);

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

  const slotCardTone = required
    ? 'border-primary-bright bg-surface-mint'
    : 'border-border-strong bg-surface-subtle';

  return (
    <article
      className={`rounded-slot border-[1.5px] border-dashed p-4 sm:p-5 flex flex-col gap-4 transition-colors duration-200 ${slotCardTone}`}
    >
      <div className="flex items-start gap-3.5">
        <div
          className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${tileClass}`}
        >
          <SlotIcon className="w-6 h-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </div>

        <div className="flex flex-col gap-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-title text-[16px] font-bold text-ink">{title}</h2>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-pill text-[12px] font-semibold border ${
                required
                  ? 'bg-accent-soft text-accent-text border-accent-border'
                  : 'bg-surface-muted text-ink-secondary border-border'
              }`}
            >
              {required ? 'Required' : 'Optional'}
            </span>
          </div>
          <p className="text-[13.5px] leading-[1.45] text-ink-secondary">{hint}</p>
        </div>
      </div>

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
        <div className="flex items-center gap-2.5 p-3.5 rounded-btn bg-surface border border-border text-[13.5px] text-ink-secondary">
          <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>Compressing and preparing file...</span>
        </div>
      ) : fileEntry ? (
        <div className="flex items-center justify-between gap-3 p-3 rounded-btn bg-surface border border-border-strong">
          <div className="flex items-center gap-3 min-w-0">
            {fileEntry.isPdf ? (
              <div className="w-12 h-12 rounded-xl bg-primary-soft text-primary flex flex-col items-center justify-center shrink-0">
                <FileText className="w-5 h-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span className="font-mono text-[9px] font-bold tracking-wide">PDF</span>
              </div>
            ) : fileEntry.previewUrl ? (
              <img
                src={fileEntry.previewUrl}
                alt={`${title} preview`}
                className="w-12 h-12 object-cover rounded-xl border border-border-strong shrink-0 bg-surface"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-surface-subtle border border-border flex items-center justify-center text-ink-muted shrink-0">
                <ImageIcon className="w-5 h-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
              </div>
            )}

            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-ink truncate">
                {fileEntry.file.name}
              </p>
              <p className="inline-flex items-center gap-1.5 text-[12.5px] text-success font-semibold tabular-nums">
                <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{formatFileSize(fileEntry.compressedSizeBytes)} · Ready</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onRemoveFile(slotKey)}
            aria-label={`Remove ${title}`}
            className="bb-interactive inline-flex items-center justify-center w-11 h-11 rounded-xl text-ink-muted hover:text-error hover:bg-error-soft shrink-0 disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
            className="bb-interactive inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-btn bg-surface text-primary border border-border-strong text-[14px] font-semibold hover:bg-primary-soft/50 hover:border-primary-border whitespace-nowrap disabled:opacity-50"
          >
            <UploadIcon className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span>{allowPdf ? 'Choose image or PDF' : 'Choose image'}</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => cameraInputRef.current?.click()}
            className="bb-interactive inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-btn bg-surface text-primary border border-border-strong text-[14px] font-semibold hover:bg-primary-soft/50 hover:border-primary-border whitespace-nowrap disabled:opacity-50"
          >
            <Camera className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span>Take photo</span>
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
  onNavigatePassports,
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
    <div className="min-h-screen w-full bb-canvas text-ink flex flex-col">
      <AppHeader
        user={user}
        authReady={authReady}
        activeRoute="upload"
        onNavigateHome={onBackHome}
        onNavigatePassports={onNavigatePassports}
        onAuthError={setErrorMessage}
      />

      <main className="bb-page-enter flex-1 w-full max-w-[780px] mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <section className="bg-surface border border-border rounded-card shadow-card p-5 sm:p-8 flex flex-col gap-6">
          <StepProgressBar
            currentStep={1}
            totalSteps={4}
            backLabel="Back to home"
            onBack={onBackHome}
          />

          <div className="flex flex-col gap-1.5">
            <h1 className="font-headline text-[24px] sm:text-[26px] font-extrabold tracking-[-0.025em] text-ink">
              Upload your documents
            </h1>
            <p className="text-[14px] leading-[1.55] text-ink-secondary">
              Accepted: images (JPEG, PNG, WebP, HEIC) up to {FRONTEND_CONFIG.upload.maxImageSizeMb}{' '}
              MB or PDF up to {FRONTEND_CONFIG.upload.maxPdfSizeMb} MB. Images are compressed in
              your browser before upload.
            </p>
          </div>

          {/* Sign-in Prompt */}
          {authReady && !user && (
            <div
              role="region"
              aria-label="Sign in required"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-slot bg-warning-soft text-warning border border-warning-border"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-surface text-warning flex items-center justify-center shrink-0 border border-warning-border">
                  <Lock className="w-5 h-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-title text-[14.5px] font-bold">Sign in to continue</h2>
                  <p className="text-[13px] text-warning">
                    Sign in with Google before extracting your bill
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignIn}
                disabled={authBusy}
                className="bb-interactive bb-btn-primary shrink-0 min-h-[44px] px-4 py-2 rounded-btn bg-primary text-on-primary text-[13.5px] font-semibold hover:bg-primary-hover whitespace-nowrap"
              >
                {authBusy ? 'Signing in...' : 'Sign in with Google'}
              </button>
            </div>
          )}

          {/* Friendly Error Banner */}
          {errorMessage && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 p-4 rounded-slot bg-error-soft text-error border border-error-border"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <div className="flex flex-col gap-0.5 min-w-0">
                  <h2 className="font-title text-[14px] font-bold">Could not extract</h2>
                  <p className="text-[13px] leading-[1.45]">{errorMessage}</p>
                </div>
              </div>
              {filesState.bill?.file && user && (
                <button
                  type="button"
                  onClick={handleExtract}
                  disabled={extracting}
                  className="bb-interactive shrink-0 min-h-[44px] px-4 rounded-btn bg-error text-on-error text-[13px] font-semibold hover:opacity-95 whitespace-nowrap"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {/* Gemini Working Skeleton Loader */}
          {extracting && <ExtractionSkeleton />}

          {/* Document Upload Slots */}
          <div className="flex flex-col gap-4">
            <UploadSlotCard
              slotKey="bill"
              title="Bill / Invoice"
              hint="Clear photo or PDF of the purchase bill."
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
              title="Warranty document"
              hint="Optional warranty card photo or PDF terms."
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
              title="Serial number photo"
              hint="Optional product sticker photo to verify the serial number."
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

          {/* Primary Action */}
          <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-border">
            <p className="text-[12.5px] text-ink-muted">
              Your documents stay private to your Google account.
            </p>
            <button
              type="button"
              onClick={handleExtract}
              disabled={!canSubmit}
              className="bb-interactive bb-btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-btn bg-primary text-on-primary text-[15px] font-semibold hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {extracting ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              ) : null}
              <span>{extracting ? 'Reading with Gemini...' : 'Extract details'}</span>
              {!extracting && (
                <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              )}
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
