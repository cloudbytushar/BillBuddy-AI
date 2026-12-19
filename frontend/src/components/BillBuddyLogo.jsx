/**
 * =============================================================================
 * BillBuddy AI — App Brand Logo Component
 * =============================================================================
 * Feature Overview:
 *   Renders the bespoke BillBuddy AI shield-and-receipt app logo with crisp
 *   framing and a resilient inline SVG fallback so the brand mark never breaks
 *   even in offline or restricted network environments.
 *
 * Use Cases:
 *   1. Header Brand Lockup: Displays the centered BillBuddy AI logo alongside
 *      the bold wordmark on the Home screen.
 *   2. Zero-Broken-Image Resilience: Gracefully falls back to a matching
 *      custom royal-blue shield-receipt vector emblem if image loading fails.
 * =============================================================================
 */

import React, { useState } from 'react';
import billBuddyLogoSrc from '../assets/billbuddy-logo.jpg';

/**
 * Render the BillBuddy AI brand logo image with a matching SVG fallback.
 *
 * @param {{ className?: string }} props - Optional sizing/container Tailwind classes.
 * @returns {React.ReactElement} Crisp framed brand logo element.
 */
export default function BillBuddyLogo({ className = 'w-9 h-9 sm:w-10 sm:h-10' }) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <div
      className={`${className} rounded-xl bg-white border border-[#DBEAFE] shadow-xs overflow-hidden flex items-center justify-center shrink-0`}
    >
      {!imageFailed ? (
        <img
          src={billBuddyLogoSrc}
          alt="BillBuddy AI logo"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className="w-full h-full object-cover scale-[1.12]"
        />
      ) : (
        <svg
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-7 h-7"
          role="img"
          aria-label="BillBuddy AI logo"
        >
          <path
            d="M20 4L33 9.5V19.5C33 27.5 27.4 33.8 20 36C12.6 33.8 7 27.5 7 19.5V9.5L20 4Z"
            stroke="#1D4ED8"
            strokeWidth="2.8"
            strokeLinejoin="round"
            fill="#EFF6FF"
          />
          <path
            d="M14.5 14H25.5V26L23 24.3L20 26L17 24.3L14.5 26V14Z"
            fill="#1D4ED8"
          />
          <path
            d="M16.5 19.8L19.1 22.3L27.5 13.5"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  );
}
