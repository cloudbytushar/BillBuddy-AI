/**
 * =============================================================================
 * BillBuddy AI — My Passports Screen (Restyled to Reference Design)
 * =============================================================================
 * Feature Overview:
 *   Lists all saved Digital Warranty Passports belonging to the signed-in
 *   owner inside the signature elevated white container card over the soft
 *   mint-to-peach ambient canvas. Includes a shimmer skeleton while loading,
 *   live IST warranty status pills, and soft card lift hover interactions.
 *   Preserves all existing Firestore list query and auth logic untouched.
 *
 * Use Cases:
 *   1. Passport Library: One-tap access to any saved product and scannable QR.
 *   2. Fast New Registration: Primary teal "Upload documents" action.
 * =============================================================================
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  HelpCircle,
  Plus,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import AppHeader from '../components/AppHeader.jsx';
import { ICON_STROKE } from '../components/BillBuddyLogo.jsx';
import { computeLiveStatusFromExpiry } from '../dates.js';
import { signInWithGoogle } from '../firebase.js';
import { logClientCall, logClientError } from '../logger.js';
import { listOwnerPassports } from '../passportStore.js';

/**
 * My Passports screen listing owner-scoped Digital Warranty Passports.
 *
 * @param {{
 *   user: import('firebase/auth').User | null,
 *   authReady: boolean,
 *   onBackHome: () => void,
 *   onNavigateUpload: () => void,
 *   onOpenPassport: (passportId: string) => void
 * }} props
 * @returns {React.ReactElement}
 */
export default function Passports({
  user,
  authReady,
  onBackHome,
  onNavigateUpload,
  onOpenPassport,
}) {
  const [loading, setLoading] = useState(true);
  const [passports, setPassports] = useState([]);
  const [errorMessage, setErrorMessage] = useState(null);
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setLoading(false);
      setPassports([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    listOwnerPassports(user.uid)
      .then((items) => {
        if (!cancelled) setPassports(items);
      })
      .catch((err) => {
        if (cancelled) return;
        logClientError('Passports.load', err);
        setErrorMessage('Could not load your saved passports. Please try again.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  /**
   * Sign in with Google to view owner passports.
   */
  async function handleSignIn() {
    logClientCall('Passports.handleSignIn');
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      logClientError('Passports.handleSignIn', error);
      setErrorMessage(error instanceof Error ? error.message : 'Sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  return (
    <div className="min-h-screen w-full bb-canvas text-ink flex flex-col">
      <AppHeader
        user={user}
        authReady={authReady}
        activeRoute="passports"
        onNavigateHome={onBackHome}
        onNavigatePassports={() => {}}
        onAuthError={setErrorMessage}
      />

      <main className="bb-page-enter flex-1 w-full max-w-[780px] mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <section className="bg-surface border border-border rounded-card shadow-card p-5 sm:p-8 flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <button
                type="button"
                onClick={onBackHome}
                className="bb-interactive inline-flex items-center gap-1 min-h-[44px] -ml-2 px-2 rounded-xl text-[13.5px] font-semibold text-primary hover:text-primary-hover"
              >
                <ChevronLeft className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>Back to home</span>
              </button>
              <h1 className="font-headline text-[24px] sm:text-[26px] font-extrabold tracking-[-0.025em] text-ink">
                My passports
              </h1>
              <p className="text-[13.5px] text-ink-secondary mt-0.5 tabular-nums">
                {passports.length} {passports.length === 1 ? 'product' : 'products'} saved
              </p>
            </div>

            <button
              type="button"
              onClick={onNavigateUpload}
              className="bb-interactive bb-btn-primary inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-btn bg-primary text-on-primary text-[14px] font-semibold hover:bg-primary-hover whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>Upload documents</span>
            </button>
          </div>

          {!authReady || loading ? (
            <div className="flex flex-col gap-3" role="status" aria-live="polite" aria-label="Loading passports">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="rounded-slot border border-border p-4 flex items-center gap-3.5"
                >
                  <div className="w-12 h-12 rounded-2xl bb-skeleton shrink-0" />
                  <div className="flex-1 flex flex-col gap-2">
                    <div className="h-3.5 w-24 rounded-pill bb-skeleton" />
                    <div className="h-4 w-48 rounded-pill bb-skeleton" />
                    <div className="h-3 w-32 rounded-pill bb-skeleton" />
                  </div>
                </div>
              ))}
            </div>
          ) : !user ? (
            <div className="rounded-slot bg-surface-subtle border border-border p-6 flex flex-col items-center text-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center">
                <ShieldCheck className="w-6 h-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1 max-w-xs">
                <h2 className="font-title text-[17px] font-bold text-ink">
                  Sign in to view passports
                </h2>
                <p className="text-[13.5px] text-ink-secondary">
                  Your Digital Warranty Passports and QR tags are private to your Google account.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignIn}
                disabled={authBusy}
                className="bb-interactive bb-btn-primary min-h-[46px] px-5 rounded-btn bg-primary text-on-primary text-[14px] font-semibold hover:bg-primary-hover"
              >
                {authBusy ? 'Signing in...' : 'Sign in with Google'}
              </button>
            </div>
          ) : errorMessage ? (
            <div
              role="alert"
              className="flex items-center gap-3 p-4 rounded-slot bg-error-soft text-error border border-error-border"
            >
              <AlertCircle className="w-5 h-5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <p className="text-[13.5px] font-medium">{errorMessage}</p>
            </div>
          ) : passports.length === 0 ? (
            <div className="rounded-slot bg-surface-mint border border-dashed border-primary-bright p-7 flex flex-col items-center text-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center">
                <QrCode className="w-6 h-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1 max-w-xs">
                <h2 className="font-title text-[17px] font-bold text-ink">No passports yet</h2>
                <p className="text-[13.5px] text-ink-secondary">
                  Upload a purchase bill to create your first Digital Warranty Passport and QR tag.
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateUpload}
                className="bb-interactive bb-btn-primary min-h-[46px] px-5 rounded-btn bg-primary text-on-primary text-[14px] font-semibold hover:bg-primary-hover"
              >
                Upload documents
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {passports.map((item) => {
                const live = computeLiveStatusFromExpiry(item.warrantyExpiry);
                let StatusIcon = HelpCircle;
                let statusLabel = 'Unknown';
                let badgeClass = 'bg-surface-muted text-ink-secondary border border-border';

                if (live.warrantyStatus === 'active' && live.daysLeft !== null) {
                  StatusIcon = CheckCircle2;
                  statusLabel = `${live.daysLeft}d left`;
                  badgeClass = 'bg-success-soft text-success border border-success-border';
                } else if (live.warrantyStatus === 'expired') {
                  StatusIcon = Clock;
                  statusLabel = 'Expired';
                  badgeClass = 'bg-error-soft text-error border border-error-border';
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenPassport(item.id)}
                    className="bb-card-lift w-full min-h-[76px] text-left bg-surface border border-border hover:border-primary-border rounded-slot p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                        <QrCode className="w-5 h-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[12px] font-bold text-primary truncate">
                          {item.brand || 'Registered Product'}
                        </p>
                        <h2 className="font-title text-[15px] font-bold text-ink truncate">
                          {item.productName || 'Unknown Product'}
                        </h2>
                        <p className="font-mono text-[12px] text-ink-muted truncate tabular-nums">
                          Expires {item.warrantyExpiry || 'Unknown'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-pill text-[11.5px] font-bold tabular-nums ${badgeClass}`}
                      >
                        <StatusIcon className="w-3.5 h-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                        <span>{statusLabel}</span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-ink-muted" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
