/**
 * =============================================================================
 * BillBuddy AI — Gemini Extraction Skeleton Loader Component
 * =============================================================================
 * Feature Overview:
 *   Displays a calm, structured skeleton loading card while Gemini analyzes
 *   uploaded bills, warranty PDFs, and serial photos. Respects
 *   `prefers-reduced-motion` via the `.bb-skeleton` CSS token class.
 *
 * Use Cases:
 *   1. Clear Working State: Replaces static spinners during `/api/extract` with
 *      a realistic preview of incoming product fields and warranty clauses.
 * =============================================================================
 */

import React from 'react';
import { Sparkles } from 'lucide-react';
import { ICON_STROKE } from './BillBuddyLogo.jsx';

/**
 * Render an accessible skeleton loader card while Gemini extracts details.
 *
 * @returns {React.ReactElement}
 */
export default function ExtractionSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-slot bg-surface-mint border border-primary-border p-4 sm:p-5 flex flex-col gap-4"
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
          <Sparkles className="w-5 h-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold text-ink">Gemini is reading your documents...</h2>
          <p className="text-[13px] text-ink-secondary">
            Extracting purchase facts, dates, and verbatim warranty clauses
          </p>
        </div>
      </div>

      {/* Structured Skeleton Preview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" aria-hidden="true">
        <div className="flex flex-col gap-1.5">
          <div className="h-3 w-24 rounded-pill bb-skeleton" />
          <div className="h-9 w-full rounded-xl bb-skeleton" />
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="h-3 w-20 rounded-pill bb-skeleton" />
          <div className="h-9 w-full rounded-xl bb-skeleton" />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <div className="h-3 w-36 rounded-pill bb-skeleton" />
          <div className="h-12 w-full rounded-xl bb-skeleton" />
        </div>
      </div>
    </div>
  );
}
