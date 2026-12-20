/**
 * =============================================================================
 * BillBuddy AI — Segmented Step Progress Bar Component
 * =============================================================================
 * Feature Overview:
 *   Renders the clean 4-step workflow header shown in the Upload screenshot:
 *   tracked uppercase monospace "STEP X OF 4" label on the left, teal
 *   "< Back to ..." link on the right, and a 4-segment horizontal progress
 *   indicator underneath.
 *
 * Use Cases:
 *   1. Orientation Across Flows: Keeps users grounded through Step 1 (Upload),
 *      Step 2 (Review & Confirm), and Step 3 (Passport & QR Tag).
 *   2. Accessible Touch Back Link: Provides a >= 44px tap target back button.
 * =============================================================================
 */

import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { ICON_STROKE } from './BillBuddyLogo.jsx';

/**
 * Render the segmented 4-step progress header.
 *
 * @param {{
 *   currentStep: number,
 *   totalSteps?: number,
 *   backLabel: string,
 *   onBack: () => void
 * }} props
 * @returns {React.ReactElement}
 */
export default function StepProgressBar({
  currentStep,
  totalSteps = 4,
  backLabel,
  onBack,
}) {
  const segments = Array.from({ length: totalSteps }, (_, index) => index + 1);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[12px] font-medium tracking-[0.14em] uppercase text-ink-muted">
          Step {currentStep} of {totalSteps}
        </span>
        <button
          type="button"
          onClick={onBack}
          className="bb-interactive inline-flex items-center gap-1 min-h-[44px] px-2 -mr-2 rounded-xl text-[14px] font-semibold text-primary hover:text-primary-hover whitespace-nowrap"
        >
          <ChevronLeft className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
      </div>

      <div
        className="grid grid-cols-4 gap-2 sm:gap-2.5"
        role="progressbar"
        aria-valuenow={currentStep}
        aria-valuemin={1}
        aria-valuemax={totalSteps}
        aria-label={`Step ${currentStep} of ${totalSteps}`}
      >
        {segments.map((stepNum) => (
          <div
            key={stepNum}
            className={`h-1.5 rounded-pill transition-colors duration-200 ${
              stepNum <= currentStep ? 'bg-primary-bright' : 'bg-progress-track'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
