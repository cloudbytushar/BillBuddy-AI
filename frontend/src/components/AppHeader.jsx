/**
 * =============================================================================
 * BillBuddy AI — Shared Top Navigation Bar Component
 * =============================================================================
 * Feature Overview:
 *   Provides the consistent white sticky navigation bar shown across the
 *   reference screenshots: left-aligned BillBuddy AI logo & wordmark, right-
 *   aligned "My passports" navigation link, user initial avatar + display name,
 *   and rounded pill Sign In / Sign Out button. Engineered mobile-first for
 *   360px screens with >= 44px touch targets and zero horizontal overflow.
 *
 * Use Cases:
 *   1. Consistent Navigation: Lets users return Home or jump to My Passports
 *      from any screen without changing routing or auth logic.
 *   2. Responsive Auth Controls: Displays full name on desktop/tablet and a
 *      clean avatar + pill action on compact 360px mobile viewports.
 * =============================================================================
 */

import React, { useState } from 'react';
import { LogOut, UserCircle2 } from 'lucide-react';
import { signInWithGoogle, signOutUser } from '../firebase.js';
import { logClientCall, logClientError } from '../logger.js';
import BillBuddyLogo, { ICON_STROKE } from './BillBuddyLogo.jsx';

/**
 * Extract the leading uppercase initial for the user's circular avatar badge.
 *
 * @param {import('firebase/auth').User | null} user
 * @returns {string}
 */
function getAvatarInitial(user) {
  const source = (user?.displayName || user?.email || 'U').trim();
  return source.charAt(0).toUpperCase() || 'U';
}

/**
 * Shared top navigation bar used across all BillBuddy AI screens.
 *
 * @param {{
 *   user: import('firebase/auth').User | null,
 *   authReady: boolean,
 *   activeRoute?: string,
 *   onNavigateHome?: () => void,
 *   onNavigatePassports?: () => void,
 *   onAuthError?: (message: string | null) => void
 * }} props
 * @returns {React.ReactElement}
 */
export default function AppHeader({
  user,
  authReady,
  activeRoute = 'home',
  onNavigateHome,
  onNavigatePassports,
  onAuthError,
}) {
  const [authBusy, setAuthBusy] = useState(false);

  /**
   * Sign in with Google via Firebase Auth popup.
   */
  async function handleSignIn() {
    logClientCall('AppHeader.handleSignIn');
    onAuthError?.(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      logClientError('AppHeader.handleSignIn', error);
      onAuthError?.(error instanceof Error ? error.message : 'Sign-in failed. Please retry.');
    } finally {
      setAuthBusy(false);
    }
  }

  /**
   * Sign the current user out cleanly.
   */
  async function handleSignOut() {
    logClientCall('AppHeader.handleSignOut');
    onAuthError?.(null);
    setAuthBusy(true);
    try {
      await signOutUser();
    } catch (error) {
      logClientError('AppHeader.handleSignOut', error);
      onAuthError?.(error instanceof Error ? error.message : 'Sign-out failed. Please retry.');
    } finally {
      setAuthBusy(false);
    }
  }

  return (
    <header className="sticky top-0 z-30 w-full bg-surface/95 backdrop-blur-sm border-b border-border print:hidden">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand Home Link */}
        {onNavigateHome ? (
          <button
            type="button"
            onClick={() => {
              logClientCall('AppHeader.navigateHome');
              onNavigateHome();
            }}
            className="bb-interactive inline-flex items-center min-h-[44px] pr-1 rounded-xl text-left focus-visible:outline-none"
            aria-label="BillBuddy AI Home"
          >
            <BillBuddyLogo />
          </button>
        ) : (
          <div className="inline-flex items-center min-h-[44px]">
            <BillBuddyLogo />
          </div>
        )}

        {/* Right Nav & Auth Cluster */}
        <nav aria-label="Account navigation" className="flex items-center gap-2 sm:gap-4 min-w-0">
          {user && onNavigatePassports && (
            <button
              type="button"
              onClick={() => {
                logClientCall('AppHeader.navigatePassports');
                onNavigatePassports();
              }}
              aria-current={activeRoute === 'passports' ? 'page' : undefined}
              className={`bb-interactive inline-flex items-center min-h-[44px] px-2 sm:px-2.5 rounded-xl text-[13px] sm:text-[14px] font-semibold whitespace-nowrap ${
                activeRoute === 'passports'
                  ? 'text-primary-hover underline underline-offset-4'
                  : 'text-primary hover:text-primary-hover'
              }`}
            >
              My passports
            </button>
          )}

          {!authReady ? (
            <span className="text-[13px] text-ink-muted whitespace-nowrap">Loading...</span>
          ) : user ? (
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="hidden sm:flex items-center gap-2 min-w-0">
                <span
                  className="w-8 h-8 rounded-full bg-avatar-bg text-on-primary inline-flex items-center justify-center text-[13px] font-bold shrink-0"
                  aria-hidden="true"
                >
                  {getAvatarInitial(user)}
                </span>
                <span className="hidden md:inline text-[14px] font-semibold text-ink max-w-[160px] truncate">
                  {user.displayName || user.email}
                </span>
              </div>

              <button
                type="button"
                onClick={handleSignOut}
                disabled={authBusy}
                aria-label="Sign out"
                className="bb-interactive inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 sm:px-4 rounded-pill bg-surface text-ink border border-border-strong text-[13px] sm:text-[14px] font-semibold hover:bg-surface-subtle hover:border-primary-border whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <LogOut className="w-4 h-4 sm:hidden text-primary" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
                <span className="sm:hidden">Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authBusy}
              className="bb-interactive inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-pill bg-surface text-ink border border-border-strong text-[13px] sm:text-[14px] font-semibold hover:bg-surface-subtle hover:border-primary-border whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <UserCircle2 className="w-4 h-4 text-primary" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>{authBusy ? 'Signing in...' : 'Sign in'}</span>
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
