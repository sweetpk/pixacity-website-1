/**
 * ============================================================================
 * FILE: src/App.jsx
 * ROLE: Root Application Component
 * ============================================================================
 * Mounts the active page view from `src/pages/`.
 * When expanding the website with multiple pages or a router, add new page
 * components in `src/pages/` and switch or route between them here.
 * ============================================================================
 */

import React from 'react';
import { ReturningSoonPage } from './pages';

export default function App() {
  return <ReturningSoonPage />;
}
