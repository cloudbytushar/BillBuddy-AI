/**
 * =============================================================================
 * BillBuddy AI — Home Screen (Restyled to Reference Design)
 * =============================================================================
 * Feature Overview:
 *   Presents the BillBuddy AI landing experience matching the reference
 *   screenshots: global navigation bar, split hero ("Scan the bill. Keep the
 *   warranty.") with vector passport illustration, three centered trust pills,
 *   and the 4-step pastel "How it works" workflow with numbered gradient
 *   badges. Preserves all existing Firebase Auth and navigation logic.
 *
 * Use Cases:
 *   1. Instant Value Clarity: Communicates the Digital Warranty Passport flow
 *      across mobile (360px), tablet, and desktop with zero hard-coded colours.
 *   2. Fast Entry: Routes directly to Document Upload (`/upload`) or saved
 *      My Passports (`/passports`), and supports Google Sign-In / Sign-Out.
 * =============================================================================
 */

import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CreditCard,
  FileCheck2,
  FileUp,
  Lock,
  LogIn,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import AppHeader from '../components/AppHeader.jsx';
import { ICON_STROKE } from '../components/BillBuddyLogo.jsx';
import HeroIllustration from '../components/HeroIllustration.jsx';
import { FRONTEND_CONFIG } from '../config.js';
import { signInWithGoogle, signOutUser } from '../firebase.js';
import { logClientCall, logClientError } from '../logger.js';

const TRUST_HIGHLIGHTS = [
  { id: 'gemini', label: 'Gemini reads your bill', Icon: Sparkles },
  { id: 'private', label: 'Your data stays private', Icon: Lock },
  { id: 'approve', label: 'You approve every result', Icon: ShieldCheck },
];

const FLOW_STEP_STYLES = {
  1: {
    cardClass: 'bg-step-1-bg border-step-1-border',
    iconClass: 'text-step-1-icon',
    Icon: FileUp,
    description:
      'Upload the bill. Add the warranty document and serial number photo if available.',
  },
  2: {
    cardClass: 'bg-step-2-bg border-step-2-border',
    iconClass: 'text-step-2-icon',
    Icon: CreditCard,
    description:
      'Gemini extracts details, you confirm flagged fields, then a QR tag is created.',
  },
  3: {
    cardClass: 'bg-step-3-bg border-step-3-border',
    iconClass: 'text-step-3-icon',
    Icon: QrCode,
    description:
      'Scan the QR tag, sign in as the owner, describe or photograph the fault.',
  },
  4: {
    cardClass: 'bg-step-4-bg border-step-4-border',
    iconClass: 'text-step-4-icon',
    Icon: FileCheck2,
    description:
      'Show a verdict with quoted clauses, then the claim draft for you to review.',
  },
};

/**
 * Home screen component presenting the hero, trust chips, Google Sign-In,
 * primary Upload Documents CTA, and the four-step BillBuddy AI workflow.
 *
 * @param {{
 *   user: import('firebase/auth').User | null,
 *   authReady: boolean,
 *   onNavigateUpload: () => void,
 *   onNavigatePassports: () => void
 * }} props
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
    <div className="min-h-screen w-full bb-canvas text-ink flex flex-col">
      <AppHeader
        user={user}
        authReady={authReady}
        activeRoute="home"
        onNavigatePassports={onNavigatePassports}
        onAuthError={setAuthError}
      />

      <main className="bb-page-enter flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 lg:pt-16 pb-12 flex flex-col gap-12 sm:gap-16">
        {/* Auth Error Banner */}
        {authError && (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-slot bg-error-soft text-error border border-error-border"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle className="w-5 h-5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <p className="text-[14px] font-medium">{authError}</p>
            </div>
            <button
              type="button"
              onClick={handleSignIn}
              className="bb-interactive shrink-0 min-h-[44px] px-4 rounded-btn bg-error text-on-error text-[13px] font-semibold hover:opacity-95"
            >
              Retry
            </button>
          </div>
        )}

        {/* Split Hero Section */}
        <section className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] items-center gap-10 lg:gap-12">
          <div className="flex flex-col items-start gap-5">
            <h1 className="font-display text-[36px] sm:text-[48px] lg:text-[56px] font-extrabold leading-[1.08] tracking-[-0.03em] text-ink text-balance">
              Scan the bill.{' '}
              <span className="bb-hero-gradient-text">Keep the warranty.</span>
            </h1>

            <p className="text-[16px] sm:text-[18px] leading-[1.55] text-ink-secondary max-w-xl">
              A Digital Warranty Passport for every product you register.
            </p>

            <p className="text-[14px] font-semibold text-primary">
              No seller partnership. No app installation.
            </p>

            {user && authReady && (
              <p className="text-[14px] text-ink-secondary">
                Signed in as{' '}
                <strong className="font-semibold text-ink">
                  {user.displayName || user.email}
                </strong>
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  logClientCall('Home.navigateToUpload');
                  onNavigateUpload();
                }}
                className="bb-interactive bb-btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-btn bg-primary text-on-primary text-[15px] font-semibold hover:bg-primary-hover whitespace-nowrap"
              >
                <span>Upload documents</span>
                <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              </button>

              {user && authReady ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      logClientCall('Home.navigateToPassports');
                      onNavigatePassports();
                    }}
                    className="bb-interactive flex-1 sm:flex-none inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-btn bg-surface text-primary border border-border-strong text-[15px] font-semibold hover:bg-surface-mint hover:border-primary-border whitespace-nowrap"
                  >
                    <span>My passports</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={authBusy}
                    className="bb-interactive inline-flex items-center justify-center min-h-[48px] px-3 text-[14px] font-semibold text-primary hover:text-primary-hover whitespace-nowrap disabled:opacity-50"
                  >
                    Sign out
                  </button>
                </>
              ) : !user && authReady ? (
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={authBusy}
                  className="bb-interactive w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-btn bg-surface text-primary border border-border-strong text-[15px] font-semibold hover:bg-surface-mint hover:border-primary-border whitespace-nowrap disabled:opacity-50"
                >
                  <LogIn className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <span>{authBusy ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="w-full flex justify-center lg:justify-end">
            <HeroIllustration />
          </div>
        </section>

        {/* Three Centered Trust Pills */}
        <section aria-label="Privacy and accuracy guarantees" className="flex flex-wrap items-center justify-center gap-3">
          {TRUST_HIGHLIGHTS.map(({ id, label, Icon }) => (
            <div
              key={id}
              className="bb-card-lift inline-flex items-center gap-2 px-4 py-2.5 rounded-pill bg-surface border border-border text-[13.5px] font-semibold text-ink"
            >
              <Icon className="w-4 h-4 text-primary-bright shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>{label}</span>
            </div>
          ))}
        </section>

        {/* Simple 4-Step Flow */}
        <section className="flex flex-col items-center gap-8" aria-labelledby="how-it-works-heading">
          <div className="flex flex-col items-center text-center gap-1.5">
            <span className="font-mono text-[12px] font-medium tracking-[0.16em] uppercase text-ink-muted">
              Simple 4-step flow
            </span>
            <h2
              id="how-it-works-heading"
              className="font-headline text-[28px] sm:text-[32px] font-extrabold tracking-[-0.025em] text-ink"
            >
              How it works
            </h2>
          </div>

          <div className="relative w-full">
            {/* Horizontal connecting gradient line on desktop */}
            <div
              aria-hidden="true"
              className="hidden lg:block absolute top-5 left-[12.5%] right-[12.5%] h-[1.5px] bb-step-connector"
            />

            <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-5">
              {FRONTEND_CONFIG.userFlowSteps.map((step) => {
                const visual = FLOW_STEP_STYLES[step.number] || FLOW_STEP_STYLES[1];
                const StepIcon = visual.Icon;
                return (
                  <li key={step.number} className="flex flex-col items-center gap-4">
                    <span
                      className="bb-step-circle relative z-10 w-10 h-10 rounded-full text-on-primary text-[15px] font-extrabold inline-flex items-center justify-center tabular-nums"
                      aria-hidden="true"
                    >
                      {step.number}
                    </span>

                    <div
                      className={`bb-card-lift w-full flex-1 rounded-step border p-6 flex flex-col items-center text-center gap-3 ${visual.cardClass}`}
                    >
                      <StepIcon
                        className={`w-9 h-9 ${visual.iconClass}`}
                        strokeWidth={ICON_STROKE}
                        aria-hidden="true"
                      />
                      <h3 className="font-title text-[16px] font-bold text-ink">
                        {step.title}
                      </h3>
                      <p className="text-[13.5px] leading-[1.55] text-ink-secondary">
                        {visual.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      </main>

      {/* Minimal Centered Footer */}
      <footer className="w-full py-6 px-4 text-center">
        <p className="text-[13px] font-semibold text-ink-muted">{FRONTEND_CONFIG.appName}</p>
        <p className="text-[12px] text-ink-muted mt-1">Service centre decides final claim</p>
      </footer>
    </div>
  );
}
