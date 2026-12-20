/**
 * =============================================================================
 * BillBuddy AI — Hero Digital Passport Illustration Component
 * =============================================================================
 * Feature Overview:
 *   Recreates the clean editorial smartphone, receipt, floating warranty card,
 *   "Days left: 342" verified badge, and floating QR square shown on the right
 *   side of the Home hero screenshot. Built exclusively with design tokens and
 *   Lucide icons at stroke width 1.75 so it stays crisp at all screen densities
 *   with zero hard-coded colours.
 *
 * Use Cases:
 *   1. Visual Focal Anchor: Visually explains "Scan the bill. Keep the
 *      warranty." at a glance on tablet and desktop (and scales cleanly on
 *      compact 360px mobile viewports).
 * =============================================================================
 */

import React from 'react';
import { CheckCircle2, QrCode, Sparkles } from 'lucide-react';
import { ICON_STROKE } from './BillBuddyLogo.jsx';

/**
 * Render the decorative Digital Warranty Passport smartphone composition.
 *
 * @returns {React.ReactElement}
 */
export default function HeroIllustration() {
  return (
    <div
      aria-hidden="true"
      className="relative mx-auto w-full max-w-[330px] sm:max-w-[380px] aspect-[1.08/1] flex items-center justify-center select-none"
    >
      {/* Soft Pastel Halo Orbs */}
      <div className="absolute left-6 bottom-8 w-44 h-44 rounded-full bg-primary-soft opacity-90" />
      <div className="absolute right-6 top-8 w-36 h-36 rounded-full bg-accent-soft opacity-95" />

      {/* Warm Accent Sparkle & Dots */}
      <Sparkles
        className="absolute left-8 sm:left-10 top-10 w-6 h-6 text-accent-bright"
        strokeWidth={ICON_STROKE}
      />
      <span className="absolute right-6 top-[46%] w-2.5 h-2.5 rounded-full bg-accent-bright" />
      <span className="absolute left-10 bottom-12 w-2 h-2 rounded-full bg-primary-bright" />

      {/* Smartphone Frame */}
      <div className="relative w-[178px] sm:w-[196px] h-[272px] sm:h-[296px] rounded-[28px] bg-surface border-[2.5px] border-ink shadow-float p-3.5 flex flex-col items-center justify-between">
        {/* Top Speaker Bar */}
        <div className="w-12 h-1.5 rounded-pill bg-border-strong" />

        {/* Receipt Paper Card Inside Phone */}
        <div className="w-full flex-1 my-3 rounded-2xl bg-surface-subtle border border-border p-3.5 flex flex-col justify-between">
          <div className="flex flex-col gap-2.5">
            <div className="w-2/3 h-2.5 rounded-pill bg-ink" />
            <div className="w-1/2 h-2 rounded-pill bg-border-strong" />
          </div>

          <div className="flex flex-col gap-2">
            <div className="w-full h-1.5 rounded-pill bg-border" />
            <div className="w-5/6 h-1.5 rounded-pill bg-border" />
            <div className="w-3/4 h-1.5 rounded-pill bg-border" />
          </div>

          <div className="flex flex-col gap-2">
            <div className="w-full h-1.5 rounded-pill bg-primary-border" />
            <div className="w-2/3 h-2 rounded-pill bg-primary-bright" />
          </div>
        </div>

        {/* Bottom Home Indicator */}
        <div className="w-14 h-1 rounded-pill bg-border-strong" />
      </div>

      {/* Floating Left Mini Warranty Card */}
      <div className="bb-card-lift absolute left-0 sm:left-1 top-[36%] w-[124px] sm:w-[138px] rounded-2xl bg-surface border border-border overflow-hidden">
        <div className="h-7 bg-primary-bright px-2.5 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-on-primary" strokeWidth={ICON_STROKE} />
          <span className="h-1.5 w-12 rounded-pill bg-on-primary/80" />
        </div>
        <div className="p-2.5 flex flex-col gap-1.5">
          <div className="w-4/5 h-2 rounded-pill bg-ink/80" />
          <div className="w-3/5 h-1.5 rounded-pill bg-border-strong" />
        </div>
      </div>

      {/* Floating Top-Right Active Warranty Pill */}
      <div className="bb-card-lift absolute right-0 sm:right-1 top-12 sm:top-14 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-pill bg-success-soft border border-success text-success text-[12px] sm:text-[13px] font-bold tabular-nums">
        <CheckCircle2 className="w-4 h-4 text-success shrink-0" strokeWidth={ICON_STROKE} />
        <span>Days left: 342</span>
      </div>

      {/* Floating Bottom-Right Scannable QR Tile */}
      <div className="bb-card-lift absolute right-2 sm:right-4 bottom-8 w-[76px] h-[76px] sm:w-[86px] sm:h-[86px] rounded-2xl bg-surface border border-border flex items-center justify-center">
        <QrCode className="w-11 h-11 sm:w-12 sm:h-12 text-ink" strokeWidth={ICON_STROKE} />
      </div>
    </div>
  );
}
