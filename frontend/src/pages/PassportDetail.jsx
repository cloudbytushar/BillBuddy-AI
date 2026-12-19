/**
 * =============================================================================
 * BillBuddy AI — Warranty Passport Detail Screen (`/p/:passportId`)
 * =============================================================================
 * Feature Overview:
 *   Displays a saved Digital Warranty Passport and its live scannable QR tag
 *   generated with the `qrcode` package. Opens directly in any phone browser
 *   when a printed QR tag is scanned (no app installation), prompts for owner
 *   Google Sign-In if signed out, and displays live IST days-remaining status,
 *   product identity, downloadable/printable QR tag, duplicate serial warning,
 *   collapsible warranty details, verbatim clauses, and attached photos.
 *
 * Use Cases:
 *   1. Instant Post-Analysis Passport & QR: Shown immediately after the user
 *      confirms extracted details on Review and creates their passport.
 *   2. Phone QR Tag Scan: Directly resolves `/p/{passportId}` in any mobile
 *      browser and verifies ownership via Firebase Auth + Firestore rules.
 *   3. Print & Download Sticker: Exports a crisp labeled QR PNG or prints the
 *      passport cleanly via `window.print()`.
 * =============================================================================
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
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
 * Resolve badge styling for a warranty clause type.
 *
 * @param {'covered' | 'excluded' | 'condition'} type
 * @returns {{ label: string, Icon: React.ComponentType<any>, badgeClass: string }}
 */
function getClauseStyle(type) {
  if (type === 'covered') {
    return { label: 'Covered', Icon: CheckCircle2, badgeClass: 'bg-[#ECFDF5] text-[#047857]' };
  }
  if (type === 'excluded') {
    return { label: 'Excluded', Icon: XCircle, badgeClass: 'bg-[#FEF2F2] text-[#B91C1C]' };
  }
  return { label: 'Condition', Icon: Info, badgeClass: 'bg-[#FFFBEB] text-[#B45309]' };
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

  // Gate: waiting for auth state or signed out owner scan
  if (!authReady || loading) {
    return (
      <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] flex flex-col items-center justify-center p-6 gap-3">
        <Loader2 className="w-8 h-8 text-[#1D4ED8] animate-spin" aria-hidden="true" />
        <p className="text-[14px] font-medium text-[#475569]">Loading Warranty Passport...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-[#E2E8F0] rounded-2xl p-6 flex flex-col items-center text-center gap-4 shadow-2xs">
          <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center">
            <Lock className="w-6 h-6" strokeWidth={2} aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-[18px] font-bold">Owner sign-in required</h1>
            <p className="text-[13px] text-[#64748B]">
              Sign in with Google to view warranty passport{' '}
              <span className="font-mono text-[#0F172A]">/p/{passportId}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={handleOwnerSignIn}
            disabled={authBusy}
            className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-[14px] font-semibold hover:bg-[#1E40AF] disabled:opacity-50"
          >
            {authBusy ? 'Signing in...' : 'Sign in with Google'}
          </button>
          <button
            type="button"
            onClick={onBackHome}
            className="text-[13px] font-semibold text-[#475569] hover:text-[#0F172A]"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  if (!passport) {
    return (
      <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-[#E2E8F0] rounded-2xl p-6 flex flex-col items-center text-center gap-4 shadow-2xs">
          <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center">
            <AlertCircle className="w-6 h-6" strokeWidth={2} aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-[18px] font-bold">Passport unavailable</h1>
            <p className="text-[13px] text-[#64748B]">
              {errorMessage || 'Could not load this warranty passport.'}
            </p>
          </div>
          <div className="w-full flex flex-col gap-2">
            <button
              type="button"
              onClick={onOpenPassports}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-[14px] font-semibold hover:bg-[#1E40AF]"
            >
              View My Passports
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] text-[14px] font-semibold"
            >
              Back to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  const liveStatus = computeLiveStatusFromExpiry(passport.warrantyExpiry);
  const clauses = Array.isArray(passport.clauses) ? passport.clauses : [];

  let StatusIcon = HelpCircle;
  let statusBadgeText = 'Status: Unknown';
  let statusBadgeClass = 'bg-[#F1F5F9] text-[#475569]';

  if (liveStatus.warrantyStatus === 'active' && liveStatus.daysLeft !== null) {
    StatusIcon = CheckCircle2;
    statusBadgeText = `${liveStatus.daysLeft} ${liveStatus.daysLeft === 1 ? 'day' : 'days'} left`;
    statusBadgeClass = 'bg-[#ECFDF5] text-[#047857]';
  } else if (liveStatus.warrantyStatus === 'expired' && liveStatus.daysLeft !== null) {
    const expiredDays = Math.abs(liveStatus.daysLeft);
    StatusIcon = Clock;
    statusBadgeText = `Expired ${expiredDays}d ago`;
    statusBadgeClass = 'bg-[#FEF2F2] text-[#B91C1C]';
  }

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] flex flex-col">
      {/* Top Bar */}
      <header className="w-full bg-white border-b border-[#E2E8F0] print:hidden">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onOpenPassports}
              aria-label="Back to My Passports"
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#F8FAFC] text-[#0F172A] border border-[#E2E8F0] hover:bg-[#F1F5F9] transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" strokeWidth={2.2} aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="font-headline text-[16px] font-bold text-[#0F172A] truncate">
                Warranty Passport
              </h1>
              <p className="font-mono text-[11px] text-[#64748B] truncate">/p/{passportId}</p>
            </div>
          </div>

          <span
            role="status"
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-[12px] font-bold tabular-nums shrink-0 ${statusBadgeClass}`}
          >
            <StatusIcon className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
            <span>{statusBadgeText}</span>
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-5 pb-10 flex flex-col gap-4">
        {/* Duplicate Serial Warning */}
        {passport.duplicateSerial && (
          <div
            role="alert"
            className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#FFFBEB] text-[#78350F] border border-[#FCD34D] print:hidden"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#D97706]" strokeWidth={2} aria-hidden="true" />
            <div className="flex flex-col gap-0.5 min-w-0">
              <h2 className="font-title text-[13px] font-bold">Duplicate serial detected</h2>
              <p className="text-[12px]">
                This brand and serial number was already registered on BillBuddy AI.
              </p>
            </div>
          </div>
        )}

        {/* Product Identity Card */}
        <section className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-2 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#1D4ED8]">
              <ShieldCheck className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
              <span>{formatValue(passport.brand)}</span>
            </span>
            <span className="font-mono text-[12px] text-[#64748B]">
              Model {formatValue(passport.modelNumber)}
            </span>
          </div>

          <h2 className="font-headline text-[20px] font-bold text-[#0F172A] leading-snug">
            {formatValue(passport.productName)}
          </h2>

          <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 pt-1 text-[12px] text-[#475569]">
            <span className="font-mono text-[#0F172A]">
              {formatValue(passport.serialFromPhoto || passport.serialNumber)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Expires {formatValue(passport.warrantyExpiry)}
            </span>
          </div>
        </section>

        {/* Embedded Scannable QR Tag Card */}
        <article className="bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col items-center gap-4 text-center shadow-2xs">
          <div className="flex items-center gap-2 text-[13px] font-bold text-[#0F172A]">
            <QrCode className="w-4 h-4 text-[#1D4ED8]" strokeWidth={2.2} aria-hidden="true" />
            <span>Scannable QR Tag</span>
          </div>

          <div className="p-3 bg-white border-2 border-[#E2E8F0] rounded-2xl">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Scannable QR code for warranty passport ${passportId}`}
                className="w-44 h-44 sm:w-48 sm:h-48 block"
              />
            ) : (
              <div className="w-44 h-44 flex items-center justify-center text-[#94A3B8]">
                <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
              </div>
            )}
          </div>

          <div className="w-full grid grid-cols-3 gap-2 print:hidden">
            <button
              type="button"
              onClick={handleDownloadQr}
              disabled={downloading || !qrDataUrl}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] text-[12.5px] font-semibold hover:bg-[#DBEAFE] transition-colors disabled:opacity-50"
            >
              <Download className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] text-[12.5px] font-semibold hover:bg-[#F1F5F9] transition-colors"
            >
              <Printer className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl bg-white text-[#0F172A] border border-[#CBD5E1] text-[12.5px] font-semibold hover:bg-[#F8FAFC] transition-colors"
            >
              {copied ? (
                <Check className="w-4 h-4 text-[#047857] shrink-0" strokeWidth={2.4} aria-hidden="true" />
              ) : (
                <Copy className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              )}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>

          <p className="text-[12px] text-[#64748B]">
            QR tag is a shortcut, not proof of ownership.
          </p>
        </article>

        {/* Collapsible Sections */}
        <div className="flex flex-col gap-3">
          {/* 1. Warranty Details (Open by default) */}
          <details open className="bg-white border border-[#E2E8F0] rounded-2xl group shadow-2xs">
            <summary className="px-4 py-3.5 flex items-center justify-between gap-2 cursor-pointer list-none">
              <span className="font-title text-[15px] font-bold text-[#0F172A]">
                Warranty Details
              </span>
              <ChevronDown
                className="w-4 h-4 text-[#64748B] group-open:rotate-180 transition-transform"
                strokeWidth={2}
                aria-hidden="true"
              />
            </summary>
            <dl className="px-4 pb-4 pt-3 border-t border-[#E2E8F0] grid grid-cols-2 gap-3.5">
              <div>
                <dt className="text-[11px] font-semibold text-[#64748B]">Purchase Date</dt>
                <dd className="font-mono text-[13px] font-semibold text-[#0F172A] tabular-nums">
                  {formatValue(passport.purchaseDate)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold text-[#64748B]">Warranty Expiry</dt>
                <dd className="font-mono text-[13px] font-semibold text-[#0F172A] tabular-nums">
                  {formatValue(passport.warrantyExpiry)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold text-[#64748B]">Return By</dt>
                <dd className="font-mono text-[13px] font-semibold text-[#0F172A] tabular-nums">
                  {formatValue(passport.returnBy)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold text-[#64748B]">Coverage</dt>
                <dd className="font-mono text-[13px] font-semibold text-[#0F172A] tabular-nums">
                  {passport.warrantyMonths !== null && passport.warrantyMonths !== undefined
                    ? `${passport.warrantyMonths} months`
                    : 'Unknown'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold text-[#64748B]">Seller</dt>
                <dd className="text-[13px] font-medium text-[#0F172A]">
                  {formatValue(passport.sellerName)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold text-[#64748B]">Invoice Number</dt>
                <dd className="font-mono text-[13px] font-medium text-[#0F172A] break-all">
                  {formatValue(passport.invoiceNumber)}
                </dd>
              </div>
            </dl>
          </details>

          {/* 2. Quoted Clauses */}
          <details className="bg-white border border-[#E2E8F0] rounded-2xl group shadow-2xs">
            <summary className="px-4 py-3.5 flex items-center justify-between gap-2 cursor-pointer list-none">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#1D4ED8]" strokeWidth={2} aria-hidden="true" />
                <span className="font-title text-[15px] font-bold text-[#0F172A]">
                  Quoted Clauses
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-[#F1F5F9] text-[#475569] text-[11px] font-bold tabular-nums">
                  {clauses.length}
                </span>
              </div>
              <ChevronDown
                className="w-4 h-4 text-[#64748B] group-open:rotate-180 transition-transform"
                strokeWidth={2}
                aria-hidden="true"
              />
            </summary>
            <div className="px-4 pb-4 pt-3 border-t border-[#E2E8F0] flex flex-col gap-3">
              {clauses.length === 0 ? (
                <p className="text-[13px] text-[#64748B]">No warranty clauses saved for this passport.</p>
              ) : (
                clauses.map((clause, idx) => {
                  const { label, Icon, badgeClass } = getClauseStyle(clause.type);
                  return (
                    <div key={`${clause.type}-${idx}`} className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold ${badgeClass}`}
                        >
                          <Icon className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
                          <span>{label}</span>
                        </span>
                        <span className="font-mono text-[11px] text-[#64748B]">
                          {clause.section || 'Policy term'}
                        </span>
                      </div>
                      <p className="text-[13px] leading-[1.5] text-[#334155]">
                        &ldquo;{clause.quote}&rdquo;
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </details>

          {/* 3. Attached Photos */}
          <details className="bg-white border border-[#E2E8F0] rounded-2xl group shadow-2xs">
            <summary className="px-4 py-3.5 flex items-center justify-between gap-2 cursor-pointer list-none">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-[#0E7490]" strokeWidth={2} aria-hidden="true" />
                <span className="font-title text-[15px] font-bold text-[#0F172A]">
                  Attached Photos
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-[#F1F5F9] text-[#475569] text-[11px] font-bold tabular-nums">
                  {files.length}
                </span>
              </div>
              <ChevronDown
                className="w-4 h-4 text-[#64748B] group-open:rotate-180 transition-transform"
                strokeWidth={2}
                aria-hidden="true"
              />
            </summary>
            <div className="px-4 pb-4 pt-3 border-t border-[#E2E8F0]">
              {files.length === 0 ? (
                <p className="text-[13px] text-[#64748B]">
                  No compressed image photos attached (PDF documents are kept as extracted text).
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {files.map((file) => (
                    <figure key={file.id} className="flex flex-col gap-1.5">
                      <img
                        src={file.dataUrl}
                        alt={getPhotoKindLabel(file.kind)}
                        className="w-full h-28 object-cover rounded-xl border border-[#CBD5E1] bg-[#F8FAFC]"
                      />
                      <figcaption className="text-[12px] font-medium text-[#475569]">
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
        <div className="grid grid-cols-2 gap-2.5 pt-2 print:hidden">
          <button
            type="button"
            onClick={onOpenPassports}
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-white text-[#0F172A] border border-[#CBD5E1] text-[13px] font-semibold hover:bg-[#F8FAFC]"
          >
            My Passports
          </button>
          <button
            type="button"
            onClick={onStartNewUpload}
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-[13px] font-semibold hover:bg-[#1E40AF]"
          >
            Register Another
          </button>
        </div>
      </main>
    </div>
  );
}
