/**
 * =============================================================================
 * BillBuddy AI — Review & Extraction Result Screen (Restyled to Reference)
 * =============================================================================
 * Feature Overview:
 *   Displays the validated server extraction result inside the signature
 *   elevated card with "STEP 2 OF 4" progress header, deterministic IST
 *   warranty summary strip, amber uncertain-field flags, red serial-mismatch
 *   alert, editable field grid, verbatim warranty clauses, and primary
 *   "Confirm & Create Passport" action. Uses exclusively centralized design
 *   tokens and Lucide icons at stroke width 1.75.
 *
 * Use Cases:
 *   1. Owner Confirmation: Lets owners verify and correct any flagged/missing
 *      fields before saving to Firestore.
 *   2. Immediate QR Generation: Creates the passport in Firestore and opens
 *      `/p/:passportId` with its scannable QR code.
 * =============================================================================
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  HelpCircle,
  Info,
  Loader2,
  QrCode,
  ReceiptText,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import AppHeader from '../components/AppHeader.jsx';
import { ICON_STROKE } from '../components/BillBuddyLogo.jsx';
import StepProgressBar from '../components/StepProgressBar.jsx';
import { FRONTEND_CONFIG } from '../config.js';
import { calculateWarrantyFactsIst } from '../dates.js';
import { logClientCall, logClientError } from '../logger.js';
import { createPassportInFirestore } from '../passportStore.js';

/**
 * Format a nullable extraction field value so missing data always shows "Unknown".
 *
 * @param {string | number | null | undefined} value - Extracted value.
 * @returns {string} Display value or "Unknown".
 */
function formatDisplayValue(value) {
  if (value === null || value === undefined || value === '') {
    return 'Unknown';
  }
  return String(value);
}

/**
 * Translate technical field keys into clean human-readable labels.
 *
 * @param {string} fieldKey - Extraction field key.
 * @returns {string} Friendly label.
 */
function getFieldLabel(fieldKey) {
  const found = FRONTEND_CONFIG.extractionFieldDefinitions.find((item) => item.key === fieldKey);
  return found ? found.label : fieldKey;
}

/**
 * Resolve human-readable label for warrantyTextSource.
 *
 * @param {'pdf_text' | 'transcribed' | 'none' | string} source
 * @returns {string}
 */
function getWarrantySourceLabel(source) {
  if (source === 'pdf_text') return 'From PDF text';
  if (source === 'transcribed') return 'Transcribed';
  return 'No warranty file';
}

/**
 * Map a clause classification type to token-based icon and styling.
 *
 * @param {'covered' | 'excluded' | 'condition'} type
 * @returns {{ label: string, Icon: React.ComponentType<any>, badgeClass: string }}
 */
function getClauseStyle(type) {
  if (type === 'covered') {
    return {
      label: 'Covered',
      Icon: CheckCircle2,
      badgeClass: 'bg-success-soft text-success border border-success-border',
    };
  }
  if (type === 'excluded') {
    return {
      label: 'Excluded',
      Icon: XCircle,
      badgeClass: 'bg-error-soft text-error border border-error-border',
    };
  }
  return {
    label: 'Condition',
    Icon: Info,
    badgeClass: 'bg-warning-soft text-warning border border-warning-border',
  };
}

/**
 * Review & Extraction Result screen component.
 *
 * @param {object} props
 * @returns {React.ReactElement}
 */
export default function Review({
  user,
  authReady = true,
  result,
  filesState,
  onBackHome,
  onBackUpload,
  onNavigatePassports,
  onPassportCreated,
}) {
  const [editedValues, setEditedValues] = useState(() => {
    const initial = {};
    for (const def of FRONTEND_CONFIG.extractionFieldDefinitions) {
      initial[def.key] = result?.[def.key] ?? null;
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const uncertainSet = useMemo(
    () => new Set(Array.isArray(result?.uncertainFields) ? result.uncertainFields : []),
    [result],
  );

  if (!result) {
    return (
      <div className="min-h-screen w-full bb-canvas text-ink flex flex-col">
        <AppHeader
          user={user}
          authReady={authReady}
          activeRoute="review"
          onNavigateHome={onBackHome}
          onNavigatePassports={onNavigatePassports}
        />
        <main className="bb-page-enter flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-surface border border-border rounded-card shadow-card p-7 flex flex-col items-center text-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center">
              <ReceiptText className="w-7 h-7" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1.5">
              <h1 className="font-headline text-[20px] font-bold text-ink">No bill scanned yet</h1>
              <p className="text-[14px] text-ink-secondary">
                Upload a purchase bill first to see extracted details and warranty clauses.
              </p>
            </div>
            <button
              type="button"
              onClick={onBackUpload}
              className="bb-interactive bb-btn-primary min-h-[46px] px-6 rounded-btn bg-primary text-on-primary text-[14px] font-semibold hover:bg-primary-hover"
            >
              Go to Upload
            </button>
          </div>
        </main>
      </div>
    );
  }

  /**
   * Allow the user to review or edit any extracted field locally on screen.
   *
   * @param {string} key - Field key.
   * @param {string} nextValue - New input string.
   */
  function handleFieldChange(key, nextValue) {
    logClientCall('Review.handleFieldChange', { key });
    const cleaned =
      nextValue.trim() === '' || nextValue.trim().toLowerCase() === 'unknown' ? null : nextValue;
    setEditedValues((prev) => ({
      ...prev,
      [key]: cleaned,
    }));
  }

  /**
   * Save confirmed fields, duplicate serial check, and compressed photos to
   * Firestore, then open the new Passport Detail screen with its scannable QR tag.
   */
  async function handleCreatePassport() {
    logClientCall('Review.handleCreatePassport', { hasUser: Boolean(user) });
    if (!user?.uid) {
      setSaveError('Please sign in with Google before creating your warranty passport.');
      return;
    }

    setSaveError(null);
    setSaving(true);
    try {
      const created = await createPassportInFirestore({
        ownerUid: user.uid,
        editedFields: editedValues,
        extractionResult: result,
        filesState,
      });
      onPassportCreated(created.passportId);
    } catch (error) {
      logClientError('Review.handleCreatePassport', error);
      setSaveError(
        'Could not save your warranty passport to Firestore. Check your connection and try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  const parsedWarrantyMonths =
    editedValues.warrantyMonths !== null &&
    editedValues.warrantyMonths !== undefined &&
    editedValues.warrantyMonths !== ''
      ? Number(editedValues.warrantyMonths)
      : null;
  const parsedReturnDays =
    editedValues.returnDays !== null &&
    editedValues.returnDays !== undefined &&
    editedValues.returnDays !== ''
      ? Number(editedValues.returnDays)
      : null;

  const liveTimeline = calculateWarrantyFactsIst(
    editedValues.purchaseDate,
    Number.isInteger(parsedWarrantyMonths) ? parsedWarrantyMonths : null,
    Number.isInteger(parsedReturnDays) ? parsedReturnDays : null,
  );

  const warrantyStatus = liveTimeline.warrantyStatus || result.warrantyStatus || 'unknown';
  const daysLeft = liveTimeline.daysLeft;
  const displayWarrantyExpiry = liveTimeline.warrantyExpiry ?? result.warrantyExpiry;
  const displayReturnBy = liveTimeline.returnBy ?? result.returnBy;
  const clauses = Array.isArray(result.clauses) ? result.clauses : [];
  const uncertainList = Array.isArray(result.uncertainFields) ? result.uncertainFields : [];

  let StatusIcon = HelpCircle;
  let statusText = 'Warranty status: Unknown';
  let statusTileClass = 'bg-surface-muted text-ink-secondary border border-border';

  if (warrantyStatus === 'active' && daysLeft !== null) {
    StatusIcon = CheckCircle2;
    statusText = `Active · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`;
    statusTileClass = 'bg-success-soft text-success border border-success-border';
  } else if (warrantyStatus === 'expired' && daysLeft !== null) {
    const expiredDays = Math.abs(daysLeft);
    StatusIcon = Clock;
    statusText = `Expired · ${expiredDays} ${expiredDays === 1 ? 'day' : 'days'} ago`;
    statusTileClass = 'bg-error-soft text-error border border-error-border';
  }

  return (
    <div className="min-h-screen w-full bb-canvas text-ink flex flex-col">
      <AppHeader
        user={user}
        authReady={authReady}
        activeRoute="review"
        onNavigateHome={onBackHome}
        onNavigatePassports={onNavigatePassports}
      />

      <main className="bb-page-enter flex-1 w-full max-w-[820px] mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-28 flex flex-col gap-5">
        <section className="bg-surface border border-border rounded-card shadow-card p-5 sm:p-8 flex flex-col gap-6">
          <StepProgressBar
            currentStep={2}
            totalSteps={4}
            backLabel="Back to upload"
            onBack={onBackUpload}
          />

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h1 className="font-headline text-[24px] sm:text-[26px] font-extrabold tracking-[-0.025em] text-ink">
                Review extracted details
              </h1>
              <p className="text-[14px] text-ink-secondary mt-1">
                Confirm highlighted fields before creating your Digital Warranty Passport.
              </p>
            </div>
            {result.modelUsed && (
              <span className="font-mono text-[11.5px] text-ink-muted shrink-0">
                {result.modelUsed}
              </span>
            )}
          </div>

          {/* Deterministic IST Warranty Summary Strip */}
          <div
            aria-label="Warranty summary"
            className="rounded-slot bg-surface-mint border border-primary-border p-4 sm:p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div
                role="status"
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-pill text-[13px] font-bold tabular-nums ${statusTileClass}`}
              >
                <StatusIcon className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{statusText}</span>
              </div>
              <span className="text-[13px] font-semibold text-ink-secondary tabular-nums">
                {Number.isInteger(parsedWarrantyMonths)
                  ? `${parsedWarrantyMonths} months warranty`
                  : 'Coverage: Unknown'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3.5 border-t border-primary-border/70">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-surface text-primary border border-primary-border flex items-center justify-center shrink-0">
                  <Calendar className="w-5 h-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-ink-muted">Warranty Expiry</p>
                  <p className="font-mono text-[14px] font-semibold text-ink tabular-nums truncate">
                    {formatDisplayValue(displayWarrantyExpiry)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-surface text-accent-text border border-accent-border flex items-center justify-center shrink-0">
                  <RotateCcw className="w-5 h-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-ink-muted">Return By</p>
                  <p className="font-mono text-[14px] font-semibold text-ink tabular-nums truncate">
                    {formatDisplayValue(displayReturnBy)}
                  </p>
                </div>
              </div>
            </div>

            <p className="text-[12px] text-ink-muted">
              Calculated in IST ({formatDisplayValue(result.todayIst)}) · Coverage depends on
              warranty terms
            </p>
          </div>

          {/* Amber Warning Banner for Uncertain / Missing Fields */}
          {uncertainList.length > 0 && (
            <div
              role="region"
              aria-label="Uncertain or missing fields warning"
              className="flex items-start gap-3 p-4 rounded-slot bg-warning-soft text-warning border border-warning-border"
            >
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <div className="flex flex-col gap-0.5 min-w-0">
                <h2 className="font-title text-[14px] font-bold">
                  Please double-check highlighted fields
                </h2>
                <p className="text-[13px] leading-[1.45]">
                  {uncertainList.map(getFieldLabel).join(', ')}
                </p>
              </div>
            </div>
          )}

          {/* Red Alert Banner for Serial Number Mismatch */}
          {result.serialMismatch && (
            <div
              role="region"
              aria-label="Serial number mismatch alert"
              className="flex items-start gap-3 p-4 rounded-slot bg-error-soft text-error border border-error-border"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <div className="flex flex-col gap-0.5 min-w-0">
                <h2 className="font-title text-[14px] font-bold">Serial number mismatch</h2>
                <p className="text-[13px] leading-[1.45]">
                  Bill:{' '}
                  <span className="font-mono font-semibold">
                    {formatDisplayValue(result.serialNumber)}
                  </span>
                  {' · '}Photo:{' '}
                  <span className="font-mono font-semibold">
                    {formatDisplayValue(result.serialFromPhoto)}
                  </span>
                </p>
              </div>
            </div>
          )}

          {/* Editable Product & Bill Fields */}
          <div className="flex flex-col gap-3" aria-labelledby="extracted-fields-heading">
            <h2 id="extracted-fields-heading" className="font-title text-[16px] font-bold text-ink">
              Product &amp; bill details
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {FRONTEND_CONFIG.extractionFieldDefinitions.map((field) => {
                const rawValue = editedValues[field.key];
                const isMissing = rawValue === null || rawValue === undefined || rawValue === '';
                const isUncertain = uncertainSet.has(field.key);
                const isSerialMismatchField =
                  Boolean(result.serialMismatch) &&
                  (field.key === 'serialFromPhoto' || field.key === 'serialNumber');

                let containerHighlight = '';
                let inputBorderClass = 'border-border-strong bg-surface';
                let flagLabel = null;
                let flagClass = '';

                if (isSerialMismatchField) {
                  containerHighlight = 'bg-error-soft p-3 rounded-slot border border-error-border';
                  inputBorderClass = 'border-error bg-surface';
                  flagLabel = 'Mismatch';
                  flagClass = 'bg-surface text-error border border-error-border';
                } else if (isMissing) {
                  containerHighlight = 'bg-warning-soft p-3 rounded-slot border border-warning-border';
                  inputBorderClass = 'border-warning-border bg-surface italic text-ink-muted';
                  flagLabel = 'Missing';
                  flagClass = 'bg-surface text-warning border border-warning-border';
                } else if (isUncertain) {
                  containerHighlight = 'bg-warning-soft p-3 rounded-slot border border-warning-border';
                  inputBorderClass = 'border-warning-bright bg-surface';
                  flagLabel = 'Check';
                  flagClass = 'bg-surface text-warning border border-warning-border';
                }

                const spanFull = field.key === 'productName' ? 'sm:col-span-2' : '';

                return (
                  <label
                    key={field.key}
                    className={`flex flex-col gap-1.5 ${spanFull} ${containerHighlight}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold text-ink-secondary">
                        {field.label}
                      </span>
                      {flagLabel && (
                        <span
                          className={`px-2 py-0.5 rounded-pill text-[11px] font-semibold ${flagClass}`}
                        >
                          {flagLabel}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={formatDisplayValue(rawValue)}
                      onChange={(e) => handleFieldChange(field.key, e.target.value)}
                      className={`bb-interactive w-full min-h-[44px] px-3.5 py-2 rounded-btn border text-[14px] text-ink focus:border-primary-bright ${
                        field.mono ? 'font-mono text-[13px] tabular-nums' : ''
                      } ${inputBorderClass}`}
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* Verbatim Warranty Clauses */}
          <div className="flex flex-col gap-3 pt-2 border-t border-border" aria-labelledby="clauses-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="clauses-heading" className="font-title text-[16px] font-bold text-ink">
                Warranty clauses
              </h2>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-pill bg-surface-subtle border border-border text-ink-secondary text-[12px] font-semibold">
                <FileText className="w-3.5 h-3.5 text-primary" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{getWarrantySourceLabel(result.warrantyTextSource)}</span>
              </span>
            </div>

            {clauses.length === 0 ? (
              <div className="rounded-slot bg-surface-subtle border border-border p-4 text-[13.5px] text-ink-secondary">
                No warranty clauses found. Upload a warranty PDF or policy photo to extract terms.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {clauses.map((clause, index) => {
                  const { label, Icon, badgeClass } = getClauseStyle(clause.type);
                  return (
                    <article
                      key={`${clause.type}-${index}`}
                      className="rounded-slot bg-surface-subtle border border-border p-4 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-pill text-[12px] font-semibold ${badgeClass}`}
                        >
                          <Icon className="w-3.5 h-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                          <span>{label}</span>
                        </span>
                        <span className="font-mono text-[11.5px] text-ink-muted">
                          {clause.section || 'Policy term'}
                        </span>
                      </div>
                      <blockquote className="text-[13.5px] leading-[1.55] text-ink">
                        &ldquo;{clause.quote}&rdquo;
                      </blockquote>
                    </article>
                  );
                })}
              </div>
            )}

            {result.warrantyText && (
              <details className="rounded-slot bg-surface-subtle border border-border group">
                <summary className="px-4 py-3.5 min-h-[44px] flex items-center justify-between gap-2 cursor-pointer list-none text-[13.5px] font-semibold text-ink">
                  <span>View full warranty text ({result.warrantyText.length} chars)</span>
                  <ChevronDown
                    className="w-4 h-4 text-ink-muted group-open:rotate-180 transition-transform duration-200"
                    strokeWidth={ICON_STROKE}
                    aria-hidden="true"
                  />
                </summary>
                <div className="px-4 pb-4 pt-3 border-t border-border">
                  <pre className="whitespace-pre-wrap break-words font-mono text-[12px] leading-[1.55] text-ink-secondary max-h-72 overflow-y-auto">
                    {result.warrantyText}
                  </pre>
                </div>
              </details>
            )}
          </div>
        </section>
      </main>

      {/* Sticky Bottom Confirmation Bar */}
      <footer className="sticky bottom-0 z-20 w-full bg-surface/95 backdrop-blur-sm border-t border-border">
        <div className="max-w-[820px] mx-auto px-4 sm:px-6 py-3 flex flex-col gap-2">
          {saveError && (
            <div
              role="alert"
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-btn bg-error-soft text-error border border-error-border text-[13px] font-medium"
            >
              <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>{saveError}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBackUpload}
              disabled={saving}
              className="bb-interactive inline-flex items-center justify-center min-h-[46px] px-4 rounded-btn bg-surface text-ink border border-border-strong text-[14px] font-semibold hover:bg-surface-subtle whitespace-nowrap disabled:opacity-50"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleCreatePassport}
              disabled={saving}
              className="bb-interactive bb-btn-primary flex-1 sm:flex-none inline-flex items-center justify-center gap-2 min-h-[46px] px-6 rounded-btn bg-primary text-on-primary text-[14.5px] font-semibold hover:bg-primary-hover whitespace-nowrap disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              ) : (
                <QrCode className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              )}
              <span>{saving ? 'Creating Passport & QR...' : 'Confirm & Create Passport'}</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
