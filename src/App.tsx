/**
 * =============================================================================
 * BillBuddy AI — Root AI Studio Preview Bridge Entry
 * =============================================================================
 * Feature Overview:
 *   Re-exports the single-source-of-truth React application from
 *   `/frontend/src/App.jsx` so the AI Studio root Vite build and the standalone
 *   `/frontend` Docker build share 100% identical UI code with zero duplication.
 *
 * Use Cases:
 *   1. AI Studio Live Preview: Renders the BillBuddy AI Step 1 interface.
 *   2. Unified Maintenance: Ensures changes in `/frontend/src` immediately
 *      apply everywhere.
 * =============================================================================
 */

import FrontendApp from '../frontend/src/App.jsx';

/**
 * Root React component rendered by `/src/main.tsx`.
 *
 * @returns Rendered BillBuddy AI application tree.
 */
export default function App() {
  return <FrontendApp />;
}
