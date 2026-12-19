/**
 * =============================================================================
 * BillBuddy AI — Scannable QR Tag Generator & Sticker Download Module
 * =============================================================================
 * Feature Overview:
 *   Generates real, camera-scannable QR codes pointing to a product's Digital
 *   Warranty Passport URL (`/p/{passportId}`) using the `qrcode` npm package.
 *   Supports crisp inline rendering and one-tap PNG sticker downloads so owners
 *   can print and stick the QR tag directly on their appliance, box, or charger.
 *
 * Use Cases:
 *   1. Inline Passport QR Rendering: Produces a high-contrast PNG data URL for
 *      instant scanning on any phone camera with zero app installation.
 *   2. Printable Sticker Export: Composes a clean, labeled PNG card containing
 *      the QR code, product name, and BillBuddy AI passport link for printing.
 * =============================================================================
 */

import QRCode from 'qrcode';
import { logClientCall, logClientError } from './logger.js';

/**
 * Build the full browser-scannable URL for a Digital Warranty Passport.
 *
 * @param {string} passportId - Random Firestore passport document ID (QR token).
 * @returns {string} Full HTTPS URL opening `/p/{passportId}`.
 */
export function buildPassportUrl(passportId) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/p/${encodeURIComponent(passportId)}`;
}

/**
 * Generate a crisp, high-contrast QR code PNG data URL for a passport ID.
 *
 * @param {string} passportId - Random passport ID token.
 * @returns {Promise<{ url: string, dataUrl: string }>} Target URL and QR PNG data URL.
 */
export async function generatePassportQrDataUrl(passportId) {
  const url = buildPassportUrl(passportId);
  logClientCall('generatePassportQrDataUrl', { passportId, url });
  try {
    const dataUrl = await QRCode.toDataURL(url, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    });
    return { url, dataUrl };
  } catch (error) {
    logClientError('generatePassportQrDataUrl', error);
    throw new Error('Could not generate QR code for this passport.');
  }
}

/**
 * Render a clean, labeled QR tag sticker PNG and trigger a browser download.
 *
 * @param {{ passportId: string, productName?: string | null, brand?: string | null }} params
 * @returns {Promise<void>}
 */
export async function downloadPassportQrSticker({ passportId, productName, brand }) {
  logClientCall('downloadPassportQrSticker', { passportId, hasProductName: Boolean(productName) });
  const { dataUrl } = await generatePassportQrDataUrl(passportId);

  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 580;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for QR download.');
  }

  // Clean white sticker background with subtle border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

  // Header label
  ctx.fillStyle = '#1D4ED8';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('BillBuddy AI · Warranty Passport', canvas.width / 2, 54);

  // Product title
  const title = (productName || brand || 'Registered Product').slice(0, 38);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(title, canvas.width / 2, 92);

  // Draw crisp QR code image
  await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 80, 114, 320, 320);
      resolve();
    };
    img.onerror = () => reject(new Error('Could not render QR image for download.'));
    img.src = dataUrl;
  });

  // Footer token + disclaimer
  ctx.fillStyle = '#475569';
  ctx.font = '600 15px monospace';
  ctx.fillText(`/p/${passportId}`, canvas.width / 2, 476);

  ctx.fillStyle = '#64748B';
  ctx.font = '14px sans-serif';
  ctx.fillText('Scan with phone camera · Shortcut only, not proof of ownership', canvas.width / 2, 514);

  const safeSlug = (productName || passportId)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `billbuddy-qr-${safeSlug || passportId}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
