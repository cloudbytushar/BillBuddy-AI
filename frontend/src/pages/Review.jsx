/**
 * =============================================================================
 * BillBuddy AI — Review & Extraction Result Screen (Step 1 Verification)
 * =============================================================================
 * Feature Overview:
 *   Displays the validated server extraction result returned by
 *   `POST /api/extract` using clean, consumer-friendly status cards and icons.
 *   Shows deterministic India-time warranty facts (status, days left,
 *   warrantyExpiry, returnBy), highlights every field in `uncertainFields`,
 *   flags bill-vs-photo serial mismatches, displays `"Unknown"` for missing
 *   data, and lists verbatim warranty clauses with their source badge.
 *
 * Use Cases:
 *   1. Quick Status Glance: Consumer-friendly order-status style header card
 *      showing Active / Expired / Unknown, expiry date, and return window.
 *   2. Missing & Uncertain Review: Clearly highlights amber uncertain/missing
 *      fields and red serial mismatches so owners can confirm every detail.
 *   3. Verbatim Clause Review: Clean color-coded Covered, Excluded, and
 *      Condition clause cards plus an expandable source warranty text drawer.
 * =============================================================================
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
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
 * Map a clause classification type to friendly icon and styling.
 *
 * @param {'covered' | 'excluded' | 'condition'} type
 * @returns {{ label: string, Icon: React.ComponentType<any>, badgeClass: string }}
 */
function getClauseStyle(type) {
  if (type === 'covered') {
    return {
      label: 'Covered',
      Icon: CheckCircle2,
      badgeClass: 'bg-[#ECFDF5] text-[#047857]',
    };
  }
  if (type === 'excluded') {
    return {
      label: 'Excluded',
      Icon: XCircle,
      badgeClass: 'bg-[#FEF2F2] text-[#B91C1C]',
    };
  }
  return {
    label: 'Condition',
    Icon: Info,
    badgeClass: 'bg-[#FFFBEB] text-[#B45309]',
  };
}

/**
 * Review & Extraction Result screen component.
 *
 * @param {{ result: Record<string, any> | null, onBackUpload: () => void, onStartNewUpload: () => void }} props
 * @returns {React.ReactElement}
 */
export default function Review({
  user,
  result,
  filesState,
  onBackUpload,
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
      <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] flex flex-col items-center justify-center p-6 text-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center">
          <ReceiptText className="w-7 h-7" strokeWidth={2} aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1 max-w-xs">
          <h1 className="font-headline text-[18px] font-bold">No bill scanned yet</h1>
          <p className="text-[13px] text-[#64748B]">
            Upload a purchase bill first to see extracted details and warranty clauses.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackUpload}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-[14px] font-semibold hover:bg-[#1E40AF]"
        >
          Go to Upload
        </button>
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
    editedValues.warrantyMonths !== null && editedValues.warrantyMonths !== undefined && editedValues.warrantyMonths !== ''
      ? Number(editedValues.warrantyMonths)
      : null;
  const parsedReturnDays =
    editedValues.returnDays !== null && editedValues.returnDays !== undefined && editedValues.returnDays !== ''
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
  let statusTileClass = 'bg-[#F1F5F9] text-[#475569]';

  if (warrantyStatus === 'active' && daysLeft !== null) {
    StatusIcon = CheckCircle2;
    statusText = `Active · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`;
    statusTileClass = 'bg-[#ECFDF5] text-[#047857]';
  } else if (warrantyStatus === 'expired' && daysLeft !== null) {
    const expiredDays = Math.abs(daysLeft);
    StatusIcon = Clock;
    statusText = `Expired · ${expiredDays} ${expiredDays === 1 ? 'day' : 'days'} ago`;
    statusTileClass = 'bg-[#FEF2F2] text-[#B91C1C]';
  }

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] flex flex-col">
      {/* Top Bar */}
      <header className="w-full bg-white border-b border-[#E2E8F0]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackUpload}
              aria-label="Back to Upload"
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] hover:bg-[#F1F5F9] transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" strokeWidth={2.2} aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="font-headline text-[16px] font-bold text-[#0F172A] truncate">
                Review Details
              </h1>
              <p className="text-[12px] text-[#64748B] truncate">Step 2 of 4 · Confirm</p>
            </div>
          </div>

          {result.modelUsed && (
            <span className="hidden sm:inline font-mono text-[11px] text-[#94A3B8] shrink-0">
              {result.modelUsed}
            </span>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 pb-28 flex flex-col gap-4">
        {/* Friendly Warranty Status Card */}
        <section
          aria-label="Warranty summary"
          className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col gap-3.5 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div
              role="status"
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-[13px] font-bold tabular-nums ${statusTileClass}`}
            >
              <StatusIcon className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              <span>{statusText}</span>
            </div>
            <span className="text-[12px] font-semibold text-[#64748B] tabular-nums">
              {Number.isInteger(parsedWarrantyMonths)
                ? `${parsedWarrantyMonths} months warranty`
                : 'Coverage: Unknown'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#E2E8F0]">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#64748B]">Warranty Expiry</p>
                <p className="font-mono text-[13px] font-semibold text-[#0F172A] tabular-nums truncate">
                  {formatDisplayValue(displayWarrantyExpiry)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#F1F5F9] text-[#475569] flex items-center justify-center shrink-0">
                <RotateCcw className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#64748B]">Return By</p>
                <p className="font-mono text-[13px] font-semibold text-[#0F172A] tabular-nums truncate">
                  {formatDisplayValue(displayReturnBy)}
                </p>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#64748B] truncate">
            Calculated in IST ({formatDisplayValue(result.todayIst)}) · Coverage depends on warranty terms
          </p>
        </section>

        {/* Amber Warning Banner for Uncertain / Missing Fields */}
        {uncertainList.length > 0 && (
          <div
            role="region"
            aria-label="Uncertain or missing fields warning"
            className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#FFFBEB] text-[#78350F] border border-[#FCD34D]"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#D97706]" strokeWidth={2} aria-hidden="true" />
            <div className="flex flex-col gap-0.5 min-w-0">
              <h2 className="font-title text-[13px] font-bold">Please double-check highlighted fields</h2>
              <p className="text-[12px] leading-[1.4]">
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
            className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#FEF2F2] text-[#7F1D1D] border border-[#FCA5A5]"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#DC2626]" strokeWidth={2} aria-hidden="true" />
            <div className="flex flex-col gap-0.5 min-w-0">
              <h2 className="font-title text-[13px] font-bold">Serial number mismatch</h2>
              <p className="text-[12px] leading-[1.4]">
                Bill:{' '}
                <span className="font-mono font-semibold">{formatDisplayValue(result.serialNumber)}</span>
                {' · '}Photo:{' '}
                <span className="font-mono font-semibold">{formatDisplayValue(result.serialFromPhoto)}</span>
              </p>
            </div>
          </div>
        )}

        {/* Extracted Fields Section */}
        <section className="flex flex-col gap-2.5" aria-labelledby="extracted-fields-heading">
          <h2
            id="extracted-fields-heading"
            className="font-headline text-[15px] font-bold text-[#0F172A] px-0.5"
          >
            Product &amp; Bill Details
          </h2>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 shadow-2xs">
            {FRONTEND_CONFIG.extractionFieldDefinitions.map((field) => {
              const rawValue = editedValues[field.key];
              const isMissing = rawValue === null || rawValue === undefined || rawValue === '';
              const isUncertain = uncertainSet.has(field.key);
              const isSerialMismatchField =
                Boolean(result.serialMismatch) &&
                (field.key === 'serialFromPhoto' || field.key === 'serialNumber');

              let containerHighlight = '';
              let inputBorderClass = 'border-[#CBD5E1] bg-white';
              let flagLabel = null;
              let flagClass = '';

              if (isSerialMismatchField) {
                containerHighlight = 'bg-[#FEF2F2] p-2.5 rounded-xl border border-[#FCA5A5]';
                inputBorderClass = 'border-[#DC2626] bg-white';
                flagLabel = 'Mismatch';
                flagClass = 'bg-[#FEE2E2] text-[#B91C1C]';
              } else if (isMissing) {
                containerHighlight = 'bg-[#FFFBEB] p-2.5 rounded-xl border border-[#FDE68A]';
                inputBorderClass = 'border-[#D97706] bg-[#F8FAFC] italic text-[#64748B]';
                flagLabel = 'Missing';
                flagClass = 'bg-[#FEF3C7] text-[#92400E]';
              } else if (isUncertain) {
                containerHighlight = 'bg-[#FFFBEB] p-2.5 rounded-xl border border-[#FDE68A]';
                inputBorderClass = 'border-[#D97706] bg-white';
                flagLabel = 'Check';
                flagClass = 'bg-[#FEF3C7] text-[#92400E]';
              }

              const spanFull = field.key === 'productName' ? 'sm:col-span-2' : '';

              return (
                <label
                  key={field.key}
                  className={`flex flex-col gap-1.5 ${spanFull} ${containerHighlight}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[#475569]">{field.label}</span>
                    {flagLabel && (
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${flagClass}`}>
                        {flagLabel}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={formatDisplayValue(rawValue)}
                    onChange={(e) => handleFieldChange(field.key, e.target.value)}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-xl border text-[14px] text-[#0F172A] focus:border-[#1D4ED8] focus:ring-1 focus:ring-[#1D4ED8] ${
                      field.mono ? 'font-mono text-[13px] tabular-nums' : ''
                    } ${inputBorderClass}`}
                  />
                </label>
              );
            })}
          </div>
        </section>

        {/* Warranty Clauses Section */}
        <section className="flex flex-col gap-2.5" aria-labelledby="clauses-heading">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h2 id="clauses-heading" className="font-headline text-[15px] font-bold text-[#0F172A]">
              Warranty Clauses
            </h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E2E8F0] text-[#475569] text-[11px] font-semibold">
              <FileText className="w-3.5 h-3.5 text-[#1D4ED8]" strokeWidth={2} aria-hidden="true" />
              <span>{getWarrantySourceLabel(result.warrantyTextSource)}</span>
            </span>
          </div>

          {clauses.length === 0 ? (
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 text-[13px] text-[#64748B]">
              No warranty clauses found. Upload a warranty PDF or policy photo to extract terms.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {clauses.map((clause, index) => {
                const { label, Icon, badgeClass } = getClauseStyle(clause.type);
                return (
                  <article
                    key={`${clause.type}-${index}`}
                    className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col gap-2 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] font-semibold ${badgeClass}`}
                      >
                        <Icon className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
                        <span>{label}</span>
                      </span>
                      <span className="font-mono text-[11px] text-[#64748B]">
                        {clause.section || 'Policy term'}
                      </span>
                    </div>
                    <blockquote className="text-[13px] leading-[1.5] text-[#334155]">
                      &ldquo;{clause.quote}&rdquo;
                    </blockquote>
                  </article>
                );
              })}
            </div>
          )}

          {/* Expandable source warranty text */}
          {result.warrantyText && (
            <details className="bg-white border border-[#E2E8F0] rounded-2xl group">
              <summary className="px-4 py-3 flex items-center justify-between gap-2 cursor-pointer list-none text-[13px] font-semibold text-[#0F172A]">
                <span>View full warranty text ({result.warrantyText.length} chars)</span>
                <ChevronDown
                  className="w-4 h-4 text-[#64748B] group-open:rotate-180 transition-transform"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </summary>
              <div className="px-4 pb-4 pt-2 border-t border-[#E2E8F0]">
                <pre className="whitespace-pre-wrap break-words font-mono text-[11.5px] leading-[1.5] text-[#334155] max-h-72 overflow-y-auto">
                  {result.warrantyText}
                </pre>
              </div>
            </details>
          )}
        </section>
      </main>

      {/* Sticky Bottom Action Bar */}
      <footer className="sticky bottom-0 z-20 w-full bg-white border-t border-[#E2E8F0]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex flex-col gap-2">
          {saveError && (
            <div
              role="alert"
              className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#FEF2F2] text-[#B91C1C] border border-[#FCA5A5] text-[12px] font-medium"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{saveError}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onBackUpload}
              disabled={saving}
              className="inline-flex items-center justify-center min-h-[46px] px-4 py-2 rounded-xl bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] text-[13px] font-semibold hover:bg-[#F1F5F9] whitespace-nowrap disabled:opacity-50"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleCreatePassport}
              disabled={saving}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2 rounded-xl bg-[#1D4ED8] text-white text-[14px] font-semibold hover:bg-[#1E40AF] active:scale-[0.99] transition-all whitespace-nowrap disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <QrCode className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
              )}
              <span>{saving ? 'Creating Passport & QR...' : 'Confirm & Create Passport'}</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
