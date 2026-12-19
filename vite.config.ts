/**
 * =============================================================================
 * BillBuddy AI — Root Vite Configuration (AI Studio Preview & Build)
 * =============================================================================
 * Feature Overview:
 *   Configures Vite for the root AI Studio workspace, enabling React,
 *   Tailwind CSS v4, static asset copying, and the preview `/api` middleware
 *   so `/api/health` and `/api/extract` operate end-to-end in AI Studio while
 *   production Docker builds serve the frontend from FastAPI.
 *
 * Use Cases:
 *   1. AI Studio Live Preview: Mounts `/api/*` middleware on port 3000.
 *   2. Production Verification: Compiles the frontend cleanly via `vite build`.
 * =============================================================================
 */

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { billBuddyPreviewApiPlugin } from './server/previewApiPlugin';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      billBuddyPreviewApiPlugin(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
