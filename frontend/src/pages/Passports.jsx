/**
 * =============================================================================
 * BillBuddy AI — My Passports Screen (`/passports`)
 * =============================================================================
 * Feature Overview:
 *   Lists all saved Digital Warranty Passports belonging to the signed-in
 *   owner in a clean, consumer-friendly card layout inspired by modern order
 *   history screens. Displays live IST warranty status, expiry date, and one-tap
 *   navigation into each product's scannable QR Passport Detail screen.
 *
 * Use Cases:
 *   1. Passport Library: Gives owners quick access to every registered product
 *      and its QR tag from any device signed in with Google.
 *   2. Fast New Registration: Includes a one-tap Scan & Upload Bill button.
 * =============================================================================
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  HelpCircle,
  Loader2,
  Plus,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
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
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] flex flex-col">
      {/* Top Bar */}
      <header className="w-full bg-white border-b border-[#E2E8F0]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              aria-label="Back to Home"
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] hover:bg-[#F1F5F9] transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" strokeWidth={2.2} aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="font-headline text-[16px] font-bold text-[#0F172A] truncate">
                My Passports
              </h1>
              <p className="text-[12px] text-[#64748B] truncate">
                {passports.length} {passports.length === 1 ? 'product' : 'products'} saved
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onNavigateUpload}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#1D4ED8] text-white text-[12px] font-semibold hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={2.4} aria-hidden="true" />
            <span>Add Bill</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 flex flex-col gap-3.5">
        {!authReady || loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <Loader2 className="w-7 h-7 text-[#1D4ED8] animate-spin" aria-hidden="true" />
            <p className="text-[13px] text-[#64748B]">Loading passports...</p>
          </div>
        ) : !user ? (
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 flex flex-col items-center text-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" strokeWidth={2} aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1 max-w-xs">
              <h2 className="font-headline text-[17px] font-bold">Sign in to view passports</h2>
              <p className="text-[13px] text-[#64748B]">
                Your Digital Warranty Passports and QR tags are private to your Google account.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authBusy}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-[14px] font-semibold hover:bg-[#1E40AF]"
            >
              {authBusy ? 'Signing in...' : 'Sign in with Google'}
            </button>
          </div>
        ) : errorMessage ? (
          <div
            role="alert"
            className="flex items-center gap-3 p-4 rounded-2xl bg-[#FEF2F2] text-[#7F1D1D] border border-[#FCA5A5]"
          >
            <AlertCircle className="w-5 h-5 shrink-0 text-[#DC2626]" aria-hidden="true" />
            <p className="text-[13px] font-medium">{errorMessage}</p>
          </div>
        ) : passports.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 flex flex-col items-center text-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center">
              <QrCode className="w-6 h-6" strokeWidth={2} aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1 max-w-xs">
              <h2 className="font-headline text-[17px] font-bold">No passports yet</h2>
              <p className="text-[13px] text-[#64748B]">
                Upload a purchase bill to create your first Digital Warranty Passport and QR tag.
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateUpload}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-[14px] font-semibold hover:bg-[#1E40AF]"
            >
              Scan &amp; Upload Bill
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {passports.map((item) => {
              const live = computeLiveStatusFromExpiry(item.warrantyExpiry);
              let StatusIcon = HelpCircle;
              let statusLabel = 'Unknown';
              let badgeClass = 'bg-[#F1F5F9] text-[#475569]';

              if (live.warrantyStatus === 'active' && live.daysLeft !== null) {
                StatusIcon = CheckCircle2;
                statusLabel = `${live.daysLeft}d left`;
                badgeClass = 'bg-[#ECFDF5] text-[#047857]';
              } else if (live.warrantyStatus === 'expired') {
                StatusIcon = Clock;
                statusLabel = 'Expired';
                badgeClass = 'bg-[#FEF2F2] text-[#B91C1C]';
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenPassport(item.id)}
                  className="w-full text-left bg-white border border-[#E2E8F0] hover:border-[#93C5FD] rounded-2xl p-4 flex items-center justify-between gap-3 transition-colors shadow-2xs"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
                      <QrCode className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#1D4ED8] truncate">
                        {item.brand || 'Registered Product'}
                      </p>
                      <h2 className="font-title text-[15px] font-bold text-[#0F172A] truncate">
                        {item.productName || 'Unknown Product'}
                      </h2>
                      <p className="font-mono text-[11.5px] text-[#64748B] truncate">
                        Expires {item.warrantyExpiry || 'Unknown'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold tabular-nums ${badgeClass}`}
                    >
                      <StatusIcon className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
                      <span>{statusLabel}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#94A3B8]" strokeWidth={2.2} aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
