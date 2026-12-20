/**
 * =============================================================================
 * BillBuddy AI — Warranty Passport Detail Screen (Restyled to Reference)
 * =============================================================================
 * Feature Overview:
 *   Displays a saved Digital Warranty Passport and its live scannable QR tag
 *   inside the signature elevated white container card over the soft ambient
 *   canvas. Keeps all owner Google Sign-In gating, Firestore loading, QR code
 *   sticker download, print, copy link, and collapsible detail logic intact
 *   while applying only centralized design tokens and Lucide 1.75 strokes.
 *
 * Use Cases:
 *   1. Instant Post-Analysis Passport & QR: Cleanly highlights active days
 *      remaining, scannable QR tag, and one-tap Download / Print / Copy Link.
 *   2. Direct Mobile QR Scan (`/p/:passportId`): Readable and ergonomic down
 *      to 360px viewports with >= 44px touch targets.
 * =============================================================================
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Download,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Loader2,
  Lock,
  Printer,
  QrCode,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import AppHeader from '../components/AppHeader.jsx';
import { ICON_STROKE } from '../components/BillBuddyLogo.jsx';
import StepProgressBar from '../components/StepProgressBar.jsx';
import { computeLiveStatusFromExpiry } from '../dates.js';
import { signInWithGoogle } from '../firebase.js';
import { logClientCall, logClientError } from '../logger.js';
import { loadPassportById } from '../passportStore.js';
import {
  buildPassportUrl,
  downloadPassportQrSticker,
  generatePassportQrDataUrl,
} from '../qrTag.js';

/**
 * Display "Unknown" for any missing value.
 *
 * @param {string | number | null | undefined} value
 * @returns {string}
 */
function formatValue(value) {
  if (value === null || value === undefined || value === '') return 'Unknown';
  return String(value);
}

/**
 * Resolve friendly photo slot label.
 *
 * @param {string} kind
 * @returns {string}
 */
function getPhotoKindLabel(kind) {
  if (kind === 'bill') return 'Purchase Bill';
  if (kind === 'warranty') return 'Warranty Document';
  if (kind === 'serialPhoto') return 'Serial Label';
  return 'Attachment';
}

/**
 * Resolve token-based badge styling for a warranty clause type.
 *
 * @param {'covered' | 'excluded' | 'condition'} type
 * @returns {{ label: string, Icon: React.ComponentType<any>, badgeClass: string }}
 */
function getClauseStyle(type) {
  if (type === 'covered') {
    return {
      label: 'Covered',
      Icon: CheckCircle2,
      badgeClass: 'bg-success-soft text-success border border-success-border',
    };
  }
  if (type === 'excluded') {
    return {
      label: 'Excluded',
      Icon: XCircle,
      badgeClass: 'bg-error-soft text-error border border-error-border',
    };
  }
  return {
    label: 'Condition',
    Icon: Info,
    badgeClass: 'bg-warning-soft text-warning border border-warning-border',
  };
}

/**
 * Warranty Passport Detail screen displaying the scannable QR tag and all saved
 * warranty facts for `/p/:passportId`.
 *
 * @param {{
 *   passportId: string,
 *   user: import('firebase/auth').User | null,
 *   authReady: boolean,
 *   onBackHome: () => void,
 *   onOpenPassports: () => void,
 *   onStartNewUpload: () => void
 * }} props
 * @returns {React.ReactElement}
 */
export default function PassportDetail({
  passportId,
  user,
  authReady,
  onBackHome,
  onOpenPassports,
  onStartNewUpload,
}) {
  const [loading, setLoading] = useState(true);
  const [passport, setPassport] = useState(null);
  const [files, setFiles] = useState([]);
  const [errorMessage, setErrorMessage] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const passportUrl = buildPassportUrl(passportId);

  useEffect(() => {
    let active = true;
    generatePassportQrDataUrl(passportId)
      .then(({ dataUrl }) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch((err) => {
        logClientError('PassportDetail.generateQr', err);
      });
    return () => {
      active = false;
    };
  }, [passportId]);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setLoading(false);
      setPassport(null);
      setFiles([]);
      setErrorMessage(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    loadPassportById(passportId)
      .then((loaded) => {
        if (cancelled) return;
        if (!loaded) {
          setPassport(null);
          setFiles([]);
          setErrorMessage('This warranty passport was not found.');
          return;
        }
        setPassport(loaded.passport);
        setFiles(loaded.files);
      })
      .catch((err) => {
        if (cancelled) return;
        logClientError('PassportDetail.loadPassport', err);
        setPassport(null);
        setFiles([]);
        setErrorMessage(
          'Passport not found or belongs to a different Google account. Sign in with the owner account.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, passportId]);

  /**
   * Sign in as the passport owner directly from a scanned QR URL.
   */
  async function handleOwnerSignIn() {
    logClientCall('PassportDetail.handleOwnerSignIn', { passportId });
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      logClientError('PassportDetail.handleOwnerSignIn', error);
      setErrorMessage(error instanceof Error ? error.message : 'Sign-in failed. Please retry.');
    } finally {
      setAuthBusy(false);
    }
  }

  /**
   * Download the labeled QR code sticker PNG.
   */
  async function handleDownloadQr() {
    logClientCall('PassportDetail.handleDownloadQr', { passportId });
    setDownloading(true);
    try {
      await downloadPassportQrSticker({
        passportId,
        productName: passport?.productName,
        brand: passport?.brand,
      });
    } catch (error) {
      logClientError('PassportDetail.handleDownloadQr', error);
    } finally {
      setDownloading(false);
    }
  }

  /**
   * Copy the scannable passport link to clipboard.
   */
  async function handleCopyLink() {
    logClientCall('PassportDetail.handleCopyLink', { passportId });
    try {
      await navigator.clipboard.writeText(passportUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      logClientError('PassportDetail.handleCopyLink', error);
    }
  }

  // Loading Skeleton State
  if (!authReady || loading) {
    return (
      <div className="min-h-screen w-full bb-canvas text-ink flex flex-col">
        <AppHeader
          user={user}
          authReady={authReady}
          activeRoute="passportDetail"
          onNavigateHome={onBackHome}
          onNavigatePassports={onOpenPassports}
        />
        <main className="bb-page-enter flex-1 w-full max-w-[760px] mx-auto px-4 sm:px-6 py-8">
          <div
            role="status"
            aria-live="polite"
            className="bg-surface border border-border rounded-card shadow-card p-6 sm:p-8 flex flex-col gap-5"
          >
            <div className="h-4 w-32 rounded-pill bb-skeleton" />
            <div className="h-7 w-64 rounded-pill bb-skeleton" />
            <div className="h-56 w-56 mx-auto rounded-slot bb-skeleton" />
            <div className="grid grid-cols-3 gap-2.5">
              <div className="h-11 rounded-btn bb-skeleton" />
              <div className="h-11 rounded-btn bb-skeleton" />
              <div className="h-11 rounded-btn bb-skeleton" />
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Owner Sign-in Gate (Scanned while signed out)
  if (!user) {
    return (
      <div className="min-h-screen w-full bb-canvas text-ink flex flex-col">
        <AppHeader
          user={user}
          authReady={authReady}
          activeRoute="passportDetail"
          onNavigateHome={onBackHome}
          onNavigatePassports={onOpenPassports}
        />
        <main className="bb-page-enter flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-surface border border-border rounded-card shadow-card p-6 sm:p-8 flex flex-col items-center text-center gap-4">
            <div className="w-13 h-13 rounded-2xl bg-primary-soft text-primary flex items-center justify-center">
              <Lock className="w-6 h-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1.5">
              <h1 className="font-headline text-[20px] font-extrabold text-ink">
                Owner sign-in required
              </h1>
              <p className="text-[14px] text-ink-secondary leading-[1.5]">
                Sign in with Google to view warranty passport{' '}
                <span className="font-mono text-[13px] text-ink">/p/{passportId}</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOwnerSignIn}
              disabled={authBusy}
              className="bb-interactive bb-btn-primary w-full min-h-[48px] px-5 rounded-btn bg-primary text-on-primary text-[15px] font-semibold hover:bg-primary-hover disabled:opacity-50"
            >
              {authBusy ? 'Signing in...' : 'Sign in with Google'}
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="bb-interactive min-h-[44px] px-4 rounded-btn text-[14px] font-semibold text-primary hover:text-primary-hover"
            >
              Back to home
            </button>
          </div>
        </main>
      </div>
    );
  }

  // Missing or Unauthorized Passport
  if (!passport) {
    return (
      <div className="min-h-screen w-full bb-canvas text-ink flex flex-col">
        <AppHeader
          user={user}
          authReady={authReady}
          activeRoute="passportDetail"
          onNavigateHome={onBackHome}
          onNavigatePassports={onOpenPassports}
        />
        <main className="bb-page-enter flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-surface border border-border rounded-card shadow-card p-6 sm:p-8 flex flex-col items-center text-center gap-4">
            <div className="w-13 h-13 rounded-2xl bg-error-soft text-error flex items-center justify-center">
              <AlertCircle className="w-6 h-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1.5">
              <h1 className="font-headline text-[20px] font-extrabold text-ink">
                Passport unavailable
              </h1>
              <p className="text-[14px] text-ink-secondary">
                {errorMessage || 'Could not load this warranty passport.'}
              </p>
            </div>
            <div className="w-full flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onOpenPassports}
                className="bb-interactive bb-btn-primary w-full min-h-[46px] px-4 rounded-btn bg-primary text-on-primary text-[14px] font-semibold hover:bg-primary-hover"
              >
                View My passports
              </button>
              <button
                type="button"
                onClick={onBackHome}
                className="bb-interactive w-full min-h-[46px] px-4 rounded-btn bg-surface text-ink border border-border-strong text-[14px] font-semibold hover:bg-surface-subtle"
              >
                Back to home
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const liveStatus = computeLiveStatusFromExpiry(passport.warrantyExpiry);
  const clauses = Array.isArray(passport.clauses) ? passport.clauses : [];

  let StatusIcon = HelpCircle;
  let statusBadgeText = 'Status: Unknown';
  let statusBadgeClass = 'bg-surface-muted text-ink-secondary border border-border';

  if (liveStatus.warrantyStatus === 'active' && liveStatus.daysLeft !== null) {
    StatusIcon = CheckCircle2;
    statusBadgeText = `Days left: ${liveStatus.daysLeft}`;
    statusBadgeClass = 'bg-success-soft text-success border border-success-border';
  } else if (liveStatus.warrantyStatus === 'expired' && liveStatus.daysLeft !== null) {
    const expiredDays = Math.abs(liveStatus.daysLeft);
    StatusIcon = Clock;
    statusBadgeText = `Expired ${expiredDays}d ago`;
    statusBadgeClass = 'bg-error-soft text-error border border-error-border';
  }

  return (
    <div className="min-h-screen w-full bb-canvas text-ink flex flex-col">
      <AppHeader
        user={user}
        authReady={authReady}
        activeRoute="passportDetail"
        onNavigateHome={onBackHome}
        onNavigatePassports={onOpenPassports}
      />

      <main className="bb-page-enter flex-1 w-full max-w-[780px] mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-12">
        <section className="bg-surface border border-border rounded-card shadow-card p-5 sm:p-8 flex flex-col gap-6">
          <div className="print:hidden">
            <StepProgressBar
              currentStep={3}
              totalSteps={4}
              backLabel="My passports"
              onBack={onOpenPassports}
            />
          </div>

          {/* Duplicate Serial Warning */}
          {passport.duplicateSerial && (
            <div
              role="alert"
              className="flex items-start gap-3 p-4 rounded-slot bg-warning-soft text-warning border border-warning-border print:hidden"
            >
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <div className="flex flex-col gap-0.5 min-w-0">
                <h2 className="font-title text-[14px] font-bold">Duplicate serial detected</h2>
                <p className="text-[13px]">
                  This brand and serial number was already registered on BillBuddy AI.
                </p>
              </div>
            </div>
          )}

          {/* Product Identity Header */}
          <div className="rounded-slot bg-surface-mint border border-primary-border p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-primary">
                <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{formatValue(passport.brand)}</span>
              </span>

              <span
                role="status"
                className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-pill text-[12.5px] font-bold tabular-nums ${statusBadgeClass}`}
              >
                <StatusIcon className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{statusBadgeText}</span>
              </span>
            </div>

            <h1 className="font-headline text-[22px] sm:text-[26px] font-extrabold text-ink leading-snug tracking-[-0.02em]">
              {formatValue(passport.productName)}
            </h1>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-ink-secondary">
              <span className="font-mono text-ink">
                Model {formatValue(passport.modelNumber)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-ink">
                SN {formatValue(passport.serialFromPhoto || passport.serialNumber)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Expires {formatValue(passport.warrantyExpiry)}
              </span>
            </div>
          </div>

          {/* Embedded Scannable QR Tag Card */}
          <article className="rounded-slot border-[1.5px] border-dashed border-primary-bright bg-surface-subtle p-5 sm:p-6 flex flex-col items-center gap-4 text-center">
            <div className="flex items-center gap-2 text-[14px] font-bold text-ink">
              <QrCode className="w-4 h-4 text-primary" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>Scannable QR Tag</span>
            </div>

            <div className="p-3.5 bg-surface border border-border-strong rounded-2xl shadow-chip">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Scannable QR code for warranty passport ${passportId}`}
                  className="w-44 h-44 sm:w-48 sm:h-48 block"
                />
              ) : (
                <div className="w-44 h-44 flex items-center justify-center text-ink-muted">
                  <Loader2 className="w-6 h-6 animate-spin" strokeWidth={ICON_STROKE} aria-hidden="true" />
                </div>
              )}
            </div>

            <p className="font-mono text-[12px] text-ink-muted break-all">/p/{passportId}</p>

            <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-2.5 print:hidden">
              <button
                type="button"
                onClick={handleDownloadQr}
                disabled={downloading || !qrDataUrl}
                className="bb-interactive inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-btn bg-primary-soft text-primary border border-primary-border text-[13.5px] font-semibold hover:bg-primary-border/40 disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="bb-interactive inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-btn bg-surface text-primary border border-border-strong text-[13.5px] font-semibold hover:bg-surface-mint"
              >
                <Printer className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>Print</span>
              </button>
              <button
                type="button"
                onClick={handleCopyLink}
                className="bb-interactive inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-btn bg-surface text-primary border border-border-strong text-[13.5px] font-semibold hover:bg-surface-mint"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-success shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                )}
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>

            <p className="text-[12.5px] text-ink-muted">
              QR tag is a shortcut, not proof of ownership.
            </p>
          </article>

          {/* Collapsible Sections */}
          <div className="flex flex-col gap-3">
            {/* 1. Warranty Details */}
            <details open className="rounded-slot bg-surface-subtle border border-border group">
              <summary className="px-4 py-3.5 min-h-[48px] flex items-center justify-between gap-2 cursor-pointer list-none">
                <span className="font-title text-[15px] font-bold text-ink">Warranty details</span>
                <ChevronDown
                  className="w-4 h-4 text-ink-muted group-open:rotate-180 transition-transform duration-200"
                  strokeWidth={ICON_STROKE}
                  aria-hidden="true"
                />
              </summary>
              <dl className="px-4 pb-4 pt-3.5 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <dt className="text-[12px] font-semibold text-ink-muted">Purchase Date</dt>
                  <dd className="font-mono text-[13.5px] font-semibold text-ink tabular-nums mt-0.5">
                    {formatValue(passport.purchaseDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-semibold text-ink-muted">Warranty Expiry</dt>
                  <dd className="font-mono text-[13.5px] font-semibold text-ink tabular-nums mt-0.5">
                    {formatValue(passport.warrantyExpiry)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-semibold text-ink-muted">Return By</dt>
                  <dd className="font-mono text-[13.5px] font-semibold text-ink tabular-nums mt-0.5">
                    {formatValue(passport.returnBy)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-semibold text-ink-muted">Coverage</dt>
                  <dd className="font-mono text-[13.5px] font-semibold text-ink tabular-nums mt-0.5">
                    {passport.warrantyMonths !== null && passport.warrantyMonths !== undefined
                      ? `${passport.warrantyMonths} months`
                      : 'Unknown'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-semibold text-ink-muted">Seller</dt>
                  <dd className="text-[13.5px] font-medium text-ink mt-0.5">
                    {formatValue(passport.sellerName)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-semibold text-ink-muted">Invoice Number</dt>
                  <dd className="font-mono text-[13.5px] font-medium text-ink break-all mt-0.5">
                    {formatValue(passport.invoiceNumber)}
                  </dd>
                </div>
              </dl>
            </details>

            {/* 2. Quoted Clauses */}
            <details className="rounded-slot bg-surface-subtle border border-border group">
              <summary className="px-4 py-3.5 min-h-[48px] flex items-center justify-between gap-2 cursor-pointer list-none">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-primary" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <span className="font-title text-[15px] font-bold text-ink">Quoted clauses</span>
                  <span className="px-2 py-0.5 rounded-pill bg-surface-muted text-ink-secondary text-[11.5px] font-bold tabular-nums">
                    {clauses.length}
                  </span>
                </div>
                <ChevronDown
                  className="w-4 h-4 text-ink-muted group-open:rotate-180 transition-transform duration-200"
                  strokeWidth={ICON_STROKE}
                  aria-hidden="true"
                />
              </summary>
              <div className="px-4 pb-4 pt-3.5 border-t border-border flex flex-col gap-3">
                {clauses.length === 0 ? (
                  <p className="text-[13.5px] text-ink-secondary">
                    No warranty clauses saved for this passport.
                  </p>
                ) : (
                  clauses.map((clause, idx) => {
                    const { label, Icon, badgeClass } = getClauseStyle(clause.type);
                    return (
                      <div
                        key={`${clause.type}-${idx}`}
                        className="rounded-btn bg-surface border border-border p-3.5 flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-pill text-[11.5px] font-semibold ${badgeClass}`}
                          >
                            <Icon className="w-3.5 h-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                            <span>{label}</span>
                          </span>
                          <span className="font-mono text-[11.5px] text-ink-muted">
                            {clause.section || 'Policy term'}
                          </span>
                        </div>
                        <p className="text-[13.5px] leading-[1.55] text-ink">
                          &ldquo;{clause.quote}&rdquo;
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </details>

            {/* 3. Attached Photos */}
            <details className="rounded-slot bg-surface-subtle border border-border group">
              <summary className="px-4 py-3.5 min-h-[48px] flex items-center justify-between gap-2 cursor-pointer list-none">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-primary" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <span className="font-title text-[15px] font-bold text-ink">Attached photos</span>
                  <span className="px-2 py-0.5 rounded-pill bg-surface-muted text-ink-secondary text-[11.5px] font-bold tabular-nums">
                    {files.length}
                  </span>
                </div>
                <ChevronDown
                  className="w-4 h-4 text-ink-muted group-open:rotate-180 transition-transform duration-200"
                  strokeWidth={ICON_STROKE}
                  aria-hidden="true"
                />
              </summary>
              <div className="px-4 pb-4 pt-3.5 border-t border-border">
                {files.length === 0 ? (
                  <p className="text-[13.5px] text-ink-secondary">
                    No compressed image photos attached (PDF documents are kept as extracted text).
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {files.map((file) => (
                      <figure key={file.id} className="flex flex-col gap-1.5">
                        <img
                          src={file.dataUrl}
                          alt={getPhotoKindLabel(file.kind)}
                          className="w-full h-36 object-cover rounded-btn border border-border-strong bg-surface"
                        />
                        <figcaption className="text-[12.5px] font-semibold text-ink-secondary">
                          {getPhotoKindLabel(file.kind)}
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                )}
              </div>
            </details>
          </div>

          {/* Bottom Quick Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border print:hidden">
            <button
              type="button"
              onClick={onOpenPassports}
              className="bb-interactive min-h-[46px] px-5 rounded-btn bg-surface text-primary border border-border-strong text-[14px] font-semibold hover:bg-surface-mint"
            >
              My passports
            </button>
            <button
              type="button"
              onClick={onStartNewUpload}
              className="bb-interactive bb-btn-primary min-h-[46px] px-5 rounded-btn bg-primary text-on-primary text-[14px] font-semibold hover:bg-primary-hover"
            >
              Register another
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
