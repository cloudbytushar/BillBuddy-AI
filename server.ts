/**
 * =============================================================================
 * BillBuddy AI — Production Node.js Full-Stack Server (AI Studio Publish)
 * =============================================================================
 * Feature Overview:
 *   Serves the compiled React + Vite frontend (`dist/`) together with the
 *   authenticated `/api/health` and `/api/extract` Express routes when the app
 *   is published and hosted through Google AI Studio (`npm run build` followed
 *   by `npm start` -> `node server.ts`).
 *
 * Use Cases:
 *   1. Production AI Studio Hosting: Handles `/api/health` and `/api/extract`
 *      using the server-side `GEMINI_API_KEY` secret and Firebase ID token check.
 *   2. Direct QR Deep Linking: Falls back all non-`/api/*` GET requests
 *      (including `/p/:passportId`, `/passports`, `/upload`, `/review`) to
 *      `dist/index.html` so scanning a QR tag from any mobile camera works.
 * =============================================================================
 */

import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_CONFIG } from './server/config.ts';
import { logFunctionCall, logServerError } from './server/logger.ts';
import { createPreviewApiRouter } from './server/previewApiPlugin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, 'dist');
const INDEX_HTML_PATH = path.join(DIST_DIR, 'index.html');

/**
 * Create and configure the production Express application serving `/api/*`
 * routes, compiled static assets, and SPA fallback routing.
 *
 * @returns Configured Express application instance.
 */
export function createProductionApp(): express.Express {
  logFunctionCall('createProductionApp', { distDir: DIST_DIR });
  const app = express();

  app.set('trust proxy', 1);
  app.use('/api', createPreviewApiRouter());

  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
  }

  // SPA fallback so direct browser loads to /p/:passportId & /passports work
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) {
      next();
      return;
    }
    if (fs.existsSync(INDEX_HTML_PATH)) {
      res.sendFile(INDEX_HTML_PATH);
      return;
    }
    res.status(503).send('Frontend build not found. Run npm run build first.');
  });

  return app;
}

/**
 * Start the HTTP server on `process.env.PORT` (default 3000) when invoked
 * directly via `node server.ts`.
 */
function startServer(): void {
  const port = Number(process.env.PORT) || 3000;
  const app = createProductionApp();
  app.listen(port, '0.0.0.0', () => {
    logFunctionCall('server.listen', {
      appName: APP_CONFIG.appName,
      port,
      distAvailable: fs.existsSync(INDEX_HTML_PATH),
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  try {
    startServer();
  } catch (error) {
    logServerError('server.start', error);
    process.exit(1);
  }
}
