/**
 * =============================================================================
 * BillBuddy AI — Brand Logo Mark Component
 * =============================================================================
 * Feature Overview:
 *   Renders the signature BillBuddy AI teal shield-check icon badge with its
 *   warm amber accent dot, matching the top navigation bar in the reference
 *   design screenshots. Uses only design tokens and Lucide icons at the shared
 *   1.75 stroke width (zero hard-coded colour values).
 *
 * Use Cases:
 *   1. Global Top Navigation: Anchors the brand identity on Home, Upload,
 *      Review, My Passports, and Passport Detail screens.
 *   2. Printable & Focused States: Remains crisp at every viewport width from
 *      360px mobile to wide desktop displays.
 * =============================================================================
 */

import React from 'react';
import { ShieldCheck } from 'lucide-react';

export const ICON_STROKE = 1.75;

/**
 * Render the BillBuddy AI icon badge with optional wordmark.
 *
 * @param {{ showWordmark?: boolean, className?: string }} props
 * @returns {React.ReactElement}
 */
export default function BillBuddyLogo({ showWordmark = true, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span className="relative inline-flex items-center justify-center w-9 h-9 rounded-xl bg-primary-bright text-on-primary shadow-chip shrink-0">
        <ShieldCheck className="w-5 h-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-accent-bright ring-1 ring-on-primary"
        />
      </span>
      {showWordmark && (
        <span className="font-display text-[19px] sm:text-[20px] font-extrabold leading-none tracking-[-0.03em] text-ink whitespace-nowrap">
          BillBuddy <span className="text-primary">AI</span>
        </span>
      )}
    </span>
  );
}
