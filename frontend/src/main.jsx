/**
 * =============================================================================
 * BillBuddy AI — Standalone Frontend Entry Point
 * =============================================================================
 * Feature Overview:
 *   Mounts the BillBuddy AI React application and global Stitch-aligned styles
 *   when building or running the standalone `/frontend` Vite project (including
 *   Stage 1 of the Cloud Run multi-stage Dockerfile).
 *
 * Use Cases:
 *   1. Docker Production Build: Entry script referenced by `/frontend/index.html`.
 *   2. Local Frontend Dev Server: Boots the app on Vite dev port 5173.
 * =============================================================================
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
