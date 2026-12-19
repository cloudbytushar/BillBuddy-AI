/**
 * =============================================================================
 * BillBuddy AI — Standalone Frontend Vite Configuration
 * =============================================================================
 * Feature Overview:
 *   Configures the React + Vite build inside /frontend for both local
 *   development (proxying /api requests to FastAPI on port 8000) and
 *   production multi-stage Docker builds served by FastAPI.
 *
 * Use Cases:
 *   1. Local Development: Proxies `/api/*` directly to `http://127.0.0.1:8000`.
 *   2. Cloud Run Container Build: Emits optimized static assets to `/frontend/dist`.
 * =============================================================================
 */

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
});
