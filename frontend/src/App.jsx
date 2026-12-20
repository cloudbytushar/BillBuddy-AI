/**
 * =============================================================================
 * BillBuddy AI — Application Root & Client-Side Router (Step 1 + Step 2)
 * =============================================================================
 * Feature Overview:
 *   Coordinates Firebase Authentication state (`onAuthStateChanged`), browser
 *   History API navigation across `/`, `/upload`, `/review`, `/passports`, and
 *   `/p/:passportId`, in-memory upload file state, and the latest server
 *   extraction result, wrapped in a resilient ErrorBoundary.
 *
 * Use Cases:
 *   1. Full Passport Flow: Navigates from Home -> Upload -> Review ->
 *      Confirm & Create Passport -> `/p/:passportId` (with scannable QR tag).
 *   2. Direct QR Tag Deep Linking: Opens `/p/:passportId` directly when scanned
 *      from any phone camera browser.
 *   3. My Passports Library: Allows signed-in owners to browse and reopen all
 *      saved Digital Warranty Passports.
 * =============================================================================
 */

import React, { Component, useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { ICON_STROKE } from './components/BillBuddyLogo.jsx';
import { subscribeToAuth } from './firebase.js';
import { logClientCall, logClientError } from './logger.js';
import Home from './pages/Home.jsx';
import PassportDetail from './pages/PassportDetail.jsx';
import Passports from './pages/Passports.jsx';
import Review from './pages/Review.jsx';
import Upload from './pages/Upload.jsx';

/**
 * ErrorBoundary catching unexpected render errors and presenting a clean Retry action.
 */
class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Something went wrong while rendering.',
    };
  }

  componentDidCatch(error) {
    logClientError('AppErrorBoundary', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bb-canvas text-ink flex flex-col items-center justify-center p-6 text-center">
          <div className="w-full max-w-md bg-surface border border-border rounded-card shadow-card p-6 sm:p-8 flex flex-col items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-error-soft text-error flex items-center justify-center">
              <AlertCircle className="w-6 h-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1">
              <h1 className="font-headline text-[19px] font-bold text-ink">
                Unexpected application error
              </h1>
              <p className="text-[13.5px] text-ink-secondary">{this.state.message}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.href = '/';
              }}
              className="bb-interactive bb-btn-primary min-h-[44px] px-5 rounded-btn bg-primary text-on-primary text-[14px] font-semibold hover:bg-primary-hover"
            >
              Retry
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Parse browser pathname into a normalized route object supporting `/p/:passportId`.
 *
 * @param {string} pathname - Current `window.location.pathname`.
 * @returns {{ name: 'home' | 'upload' | 'review' | 'passports' | 'passportDetail', passportId?: string }}
 */
function resolveRoute(pathname) {
  if (pathname === '/upload') return { name: 'upload' };
  if (pathname === '/review') return { name: 'review' };
  if (pathname === '/passports') return { name: 'passports' };
  const passportMatch = /^\/p\/([a-zA-Z0-9_-]+)\/?$/.exec(pathname);
  if (passportMatch) {
    return { name: 'passportDetail', passportId: passportMatch[1] };
  }
  return { name: 'home' };
}

/**
 * Main BillBuddy AI application component.
 *
 * @returns {React.ReactElement}
 */
export default function App() {
  const [route, setRoute] = useState(() => resolveRoute(window.location.pathname));
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [filesState, setFilesState] = useState({
    bill: null,
    warranty: null,
    serialPhoto: null,
  });
  const [extractionResult, setExtractionResult] = useState(null);

  useEffect(() => {
    logClientCall('App.mountAuthSubscription');
    const unsubscribe = subscribeToAuth((nextUser) => {
      logClientCall('App.onAuthStateChanged', { signedIn: Boolean(nextUser) });
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    /**
     * Synchronize React route state when browser history changes.
     */
    function handlePopState() {
      setRoute(resolveRoute(window.location.pathname));
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  /**
   * Navigate programmatically to any route and scroll to top.
   *
   * @param {string} nextPath
   */
  function navigate(nextPath) {
    logClientCall('App.navigate', { from: route.name, to: nextPath });
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute(resolveRoute(nextPath));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /**
   * Store the server extraction payload and transition to /review.
   *
   * @param {Record<string, unknown>} result
   */
  function handleExtractionComplete(result) {
    logClientCall('App.handleExtractionComplete');
    setExtractionResult(result);
    navigate('/review');
  }

  /**
   * Clear temporary upload files and navigate to the newly created passport's QR screen.
   *
   * @param {string} passportId
   */
  function handlePassportCreated(passportId) {
    logClientCall('App.handlePassportCreated', { passportId });
    for (const key of ['bill', 'warranty', 'serialPhoto']) {
      if (filesState[key]?.previewUrl) {
        URL.revokeObjectURL(filesState[key].previewUrl);
      }
    }
    setFilesState({ bill: null, warranty: null, serialPhoto: null });
    setExtractionResult(null);
    navigate(`/p/${passportId}`);
  }

  /**
   * Clear uploaded files and previous extraction result to start a fresh capture.
   */
  function handleStartNewUpload() {
    logClientCall('App.handleStartNewUpload');
    for (const key of ['bill', 'warranty', 'serialPhoto']) {
      if (filesState[key]?.previewUrl) {
        URL.revokeObjectURL(filesState[key].previewUrl);
      }
    }
    setFilesState({ bill: null, warranty: null, serialPhoto: null });
    setExtractionResult(null);
    navigate('/upload');
  }

  return (
    <AppErrorBoundary>
      {route.name === 'upload' ? (
        <Upload
          user={user}
          authReady={authReady}
          filesState={filesState}
          onFilesChange={setFilesState}
          onBackHome={() => navigate('/')}
          onNavigatePassports={() => navigate('/passports')}
          onExtractionComplete={handleExtractionComplete}
        />
      ) : route.name === 'review' ? (
        <Review
          user={user}
          authReady={authReady}
          result={extractionResult}
          filesState={filesState}
          onBackHome={() => navigate('/')}
          onBackUpload={() => navigate('/upload')}
          onNavigatePassports={() => navigate('/passports')}
          onPassportCreated={handlePassportCreated}
        />
      ) : route.name === 'passports' ? (
        <Passports
          user={user}
          authReady={authReady}
          onBackHome={() => navigate('/')}
          onNavigateUpload={handleStartNewUpload}
          onOpenPassport={(passportId) => navigate(`/p/${passportId}`)}
        />
      ) : route.name === 'passportDetail' && route.passportId ? (
        <PassportDetail
          passportId={route.passportId}
          user={user}
          authReady={authReady}
          onBackHome={() => navigate('/')}
          onOpenPassports={() => navigate('/passports')}
          onStartNewUpload={handleStartNewUpload}
        />
      ) : (
        <Home
          user={user}
          authReady={authReady}
          onNavigateUpload={() => navigate('/upload')}
          onNavigatePassports={() => navigate('/passports')}
        />
      )}
    </AppErrorBoundary>
  );
}
