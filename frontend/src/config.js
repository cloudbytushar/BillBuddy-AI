/**
 * =============================================================================
 * BillBuddy AI — Centralized Frontend Configuration Module
 * =============================================================================
 * Feature Overview:
 *   Stores all configurable client-side constants in one place: product copy,
 *   the four user-flow steps, upload file size limits, accepted MIME types,
 *   browser image compression thresholds, and backend API route paths.
 *
 * Use Cases:
 *   1. Single Source of Truth: Prevents scattered magic numbers across pages
 *      and utility modules.
 *   2. Upload & Compression Parity: Matches the server's 4 MB image ceiling
 *      and 20 MB PDF ceiling, targeting crisp compressed JPEG outputs suitable
 *      for Gemini OCR and upcoming <600 KB passport photo storage.
 *   3. Consistent Copy: Keeps product name, team name, tagline, and the four
 *      home-screen workflow steps aligned with the binding specification.
 * =============================================================================
 */

export const FRONTEND_CONFIG = {
  appName: 'BillBuddy AI',
  fullProductName: 'BillBuddy AI: Scan to Claim',
  subtitle: 'Scan to Claim · ClaimCraft',
  teamName: 'ClaimCraft',
  tagline: 'A Digital Warranty Passport for every product you register.',
  heroHint: 'Snap your bill, save warranty proof, and draft claims in seconds.',
  version: 'v1.0',

  apiBasePath: '/api',
  endpoints: {
    health: '/api/health',
    extract: '/api/extract',
  },

  upload: {
    maxFileSizeBytes: 4 * 1024 * 1024,
    maxFileSizeMb: 4,
    maxImageSizeBytes: 4 * 1024 * 1024,
    maxImageSizeMb: 4,
    maxPdfSizeBytes: 20 * 1024 * 1024,
    maxPdfSizeMb: 20,
    acceptedBillAndWarrantyMimeTypes: [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/heic',
      'image/heif',
      'application/pdf',
    ],
    acceptedSerialPhotoMimeTypes: [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/heic',
      'image/heif',
    ],
    compression: {
      maxDimensionPx: 1800,
      initialQuality: 0.84,
      minQuality: 0.55,
      targetMaxBytes: 580 * 1024, // Keep compressed photos under 600 KB
    },
  },

  userFlowSteps: [
    {
      number: 1,
      icon: 'camera',
      title: 'Capture',
      hint: 'Snap your bill or PDF',
    },
    {
      number: 2,
      icon: 'shield',
      title: 'Create passport',
      hint: 'Check details & get QR',
    },
    {
      number: 3,
      icon: 'qr',
      title: 'Scan and report',
      hint: 'Scan tag & report fault',
    },
    {
      number: 4,
      icon: 'fileCheck',
      title: 'Assess and draft',
      hint: 'View verdict & claim draft',
    },
  ],

  extractionFieldDefinitions: [
    { key: 'productName', label: 'Product Name', mono: false },
    { key: 'brand', label: 'Brand', mono: false },
    { key: 'modelNumber', label: 'Model Number', mono: true },
    { key: 'serialNumber', label: 'Serial Number (from bill)', mono: true },
    { key: 'serialFromPhoto', label: 'Serial from Photo', mono: true },
    { key: 'sellerName', label: 'Seller Name', mono: false },
    { key: 'invoiceNumber', label: 'Invoice Number', mono: true },
    { key: 'purchaseDate', label: 'Purchase Date', mono: true },
    { key: 'warrantyMonths', label: 'Warranty Months', mono: true },
    { key: 'returnDays', label: 'Return Days', mono: true },
  ],
};
