/**
 * ============================================================================
 * FILE: vite.config.js
 * ROLE: Vite Build & Dev Server Configuration
 * ============================================================================
 * Configured so that:
 *   1. Source code lives cleanly inside `src/` (`root: 'src'`).
 *   2. Static public files live in `public/` (`publicDir: '../public'`).
 *   3. Running `npm run build` outputs the compiled site directly to the
 *      repository root (`outDir: '..'`) so GitHub Pages (`www.pixacity.com`)
 *      serves the latest build immediately from the `main` branch.
 * ============================================================================
 */

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Cleans the root `assets/` bundle directory before each production build
 * so old hashed JS/CSS bundles do not accumulate in the repository root.
 */
function cleanRootAssetsPlugin() {
  return {
    name: 'clean-root-assets',
    buildStart() {
      const assetsDir = path.resolve(__dirname, 'assets');
      if (fs.existsSync(assetsDir)) {
        fs.rmSync(assetsDir, { recursive: true, force: true });
      }
    }
  };
}

export default defineConfig({
  root: 'src',
  base: './',
  publicDir: false,
  plugins: [
    react(),
    tailwindcss(),
    cleanRootAssetsPlugin()
  ],
  build: {
    outDir: '..',
    emptyOutDir: false
  },
  server: {
    port: 3000,
    open: false
  }
});
