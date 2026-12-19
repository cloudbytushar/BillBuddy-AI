/**
 * =============================================================================
 * BillBuddy AI — Home Screen (Step 1)
 * =============================================================================
 * Feature Overview:
 *   Renders a clean, consumer-friendly mobile-first Home screen for BillBuddy
 *   AI: Scan to Claim (Team ClaimCraft). Uses crisp, friendly icon tiles and
 *   short plain-language labels inspired by modern consumer shopping apps,
 *   while preserving the exact tagline, Google Sign-In, primary Scan & Upload
 *   CTA, and the four-step user workflow.
 *
 * Use Cases:
 *   1. Instant Clarity: Shows the 4 Scan-to-Claim steps in scannable icon
 *      cards without dense technical copy.
 *   2. Google Authentication: Lets owners sign in with Google via Firebase
 *      Auth popup so document extraction calls carry a verified Bearer token.
 *   3. Fast Entry to Upload: Routes directly into the Capture / Upload screen.
 * =============================================================================
 */

import React, { useState } from 'react';
import {
  AlertCircle,
  Camera,
  ChevronRight,
  FileCheck2,
  LogIn,
  LogOut,
  QrCode,
  ScanLine,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { FRONTEND_CONFIG } from '../config.js';
import BillBuddyLogo from '../components/BillBuddyLogo.jsx';
import { signInWithGoogle, signOutUser } from '../firebase.js';
import { logClientCall, logClientError } from '../logger.js';

/**
 * Compute up to two uppercase initials from a Firebase user's name or email.
 *
 * @param {import('firebase/auth').User | null} user - Current Firebase user.
 * @returns {string} One- or two-character initials badge text.
 */
function getUserInitials(user) {
  const source = (user?.displayName || user?.email || 'U').trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

/**
 * Render a clean, friendly consumer-style icon tile for each workflow step.
 *
 * @param {string} iconKey - Step icon identifier.
 * @returns {React.ReactElement} Styled icon container.
 */
function renderStepIconTile(iconKey) {
  switch (iconKey) {
    case 'camera':
      return (
        <div className="w-11 h-11 rounded-2xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
          <Camera className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
        </div>
      );
    case 'shield':
      return (
        <div className="w-11 h-11 rounded-2xl bg-[#EEF2FF] text-[#4338CA] flex items-center justify-center shrink-0">
          <ShieldCheck className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
        </div>
      );
    case 'qr':
      return (
        <div className="w-11 h-11 rounded-2xl bg-[#ECFEFF] text-[#0E7490] flex items-center justify-center shrink-0">
          <QrCode className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
        </div>
      );
    default:
      return (
        <div className="w-11 h-11 rounded-2xl bg-[#ECFDF5] text-[#047857] flex items-center justify-center shrink-0">
          <FileCheck2 className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
        </div>
      );
  }
}

/**
 * Home screen component presenting the centered BillBuddy AI brand lockup,
 * Google Sign-In, concise hero CTA, and the four-step BillBuddy AI workflow.
 *
 * @param {{ user: import('firebase/auth').User | null, authReady: boolean, onNavigateUpload: () => void, onNavigatePassports: () => void }} props
 * @returns {React.ReactElement}
 */
export default function Home({ user, authReady, onNavigateUpload, onNavigatePassports }) {
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState(null);

  /**
   * Trigger Firebase Google Sign-In and surface any friendly error with retry.
   */
  async function handleSignIn() {
    logClientCall('Home.handleSignIn');
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      logClientError('Home.handleSignIn', error);
      setAuthError(error instanceof Error ? error.message : 'Sign-in failed. Please retry.');
    } finally {
      setAuthBusy(false);
    }
  }

  /**
   * Sign the current user out cleanly.
   */
  async function handleSignOut() {
    logClientCall('Home.handleSignOut');
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signOutUser();
    } catch (error) {
      logClientError('Home.handleSignOut', error);
      setAuthError(error instanceof Error ? error.message : 'Sign-out failed. Please retry.');
    } finally {
      setAuthBusy(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] flex flex-col">
      {/* Clean Centered Brand Header */}
      <header className="w-full bg-white border-b border-[#E2E8F0]">
        <div className="max-w-3xl mx-auto px-3 sm:px-6 py-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          {/* Left balancing spacer so logo + BillBuddy AI sit dead center */}
          <div aria-hidden="true" />

          {/* Centered App Logo & Bold Wordmark */}
          <div className="justify-self-center flex items-center gap-2.5 min-w-0">
            <BillBuddyLogo className="w-9 h-9 sm:w-10 sm:h-10" />
            <h1 className="font-display text-[21px] sm:text-[26px] font-extrabold leading-none tracking-[-0.03em] text-[#0F172A] whitespace-nowrap select-none">
              BillBuddy <span className="text-[#1D4ED8]">AI</span>
            </h1>
          </div>

          {/* Auth Controls */}
          <div className="justify-self-end shrink-0">
            {!authReady ? (
              <span className="text-[12px] text-[#64748B]">Loading...</span>
            ) : user ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <div
                  className="w-8 h-8 rounded-full bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] flex items-center justify-center text-[12px] font-bold shrink-0"
                  title={user.displayName || user.email || 'Signed-in user'}
                  aria-label={`Signed in as ${user.displayName || user.email || 'user'}`}
                >
                  {getUserInitials(user)}
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={authBusy}
                  aria-label="Sign out"
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-[12px] font-semibold text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <LogOut className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 sm:px-3.5 py-1.5 rounded-xl bg-white text-[#0F172A] border border-[#CBD5E1] text-[12px] font-semibold hover:bg-[#F8FAFC] transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <UserCircle2 className="w-4 h-4 text-[#1D4ED8]" strokeWidth={2} aria-hidden="true" />
                <span>{authBusy ? 'Signing in...' : 'Sign in'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
        {/* Auth Error Banner */}
        {authError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#FEF2F2] text-[#7F1D1D] border border-[#FCA5A5]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle className="w-5 h-5 shrink-0 text-[#DC2626]" strokeWidth={2} aria-hidden="true" />
              <p className="text-[13px] font-medium">{authError}</p>
            </div>
            <button
              type="button"
              onClick={handleSignIn}
              className="shrink-0 min-h-[34px] px-3 py-1 rounded-lg bg-[#DC2626] text-white text-[12px] font-semibold hover:opacity-90"
            >
              Retry
            </button>
          </div>
        )}

        {/* Friendly Hero Card */}
        <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 flex flex-col items-center text-center gap-4 shadow-2xs">
          <div className="flex flex-col items-center gap-1.5 max-w-md">
            <h2 className="font-display text-[24px] sm:text-[32px] font-extrabold leading-[1.15] tracking-[-0.025em] text-[#0F172A] text-balance">
              {FRONTEND_CONFIG.tagline}
            </h2>
            <p className="text-[14px] sm:text-[15px] font-medium text-[#475569]">
              {FRONTEND_CONFIG.heroHint}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                logClientCall('Home.navigateToUpload');
                onNavigateUpload();
              }}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-[#1D4ED8] text-white text-[15px] font-semibold hover:bg-[#1E40AF] active:scale-[0.99] transition-all whitespace-nowrap"
            >
              <ScanLine className="w-5 h-5" strokeWidth={2.2} aria-hidden="true" />
              <span>Scan &amp; Upload Bill</span>
              <ChevronRight className="w-4 h-4 opacity-80" strokeWidth={2.4} aria-hidden="true" />
            </button>

            {user && authReady ? (
              <button
                type="button"
                onClick={() => {
                  logClientCall('Home.navigateToPassports');
                  onNavigatePassports();
                }}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] text-[14px] font-semibold hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
              >
                <QrCode className="w-4 h-4 text-[#1D4ED8]" strokeWidth={2.2} aria-hidden="true" />
                <span>My Passports</span>
              </button>
            ) : !user && authReady ? (
              <button
                type="button"
                onClick={handleSignIn}
                disabled={authBusy}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] text-[14px] font-semibold hover:bg-[#F1F5F9] transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <LogIn className="w-4 h-4 text-[#1D4ED8]" strokeWidth={2.2} aria-hidden="true" />
                <span>{authBusy ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            ) : null}
          </div>
        </section>

        {/* Clean 4-Step Grid (Consumer App Icon Tiles) */}
        <section className="flex flex-col gap-3" aria-labelledby="how-it-works-heading">
          <div className="flex items-center justify-between px-0.5">
            <h3
              id="how-it-works-heading"
              className="font-headline text-[15px] font-bold text-[#0F172A]"
            >
              How it works
            </h3>
            <span className="text-[12px] font-medium text-[#64748B]">4 easy steps</span>
          </div>

          <ol className="grid grid-cols-2 gap-3">
            {FRONTEND_CONFIG.userFlowSteps.map((step) => (
              <li
                key={step.number}
                className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col gap-3 shadow-2xs"
              >
                <div className="flex items-center justify-between">
                  {renderStepIconTile(step.icon)}
                  <span className="text-[12px] font-bold text-[#94A3B8] tabular-nums">
                    0{step.number}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <h4 className="font-title text-[14px] font-bold text-[#0F172A] truncate">
                    {step.title}
                  </h4>
                  <p className="text-[12px] text-[#64748B] truncate">
                    {step.hint}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="w-full border-t border-[#E2E8F0] bg-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
          <span className="truncate font-semibold text-[#475569]">{FRONTEND_CONFIG.appName}</span>
          <span className="truncate">Service centre decides final claim</span>
        </div>
      </footer>
    </div>
  );
}
