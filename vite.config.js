import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { themeInitScript } from '@dawn-studio/theme';
import { THEME } from './src/lib/theme.js';
import { offline } from './offline.mjs';

// Sets the saved theme before first paint, on both pages.
const themeScript = {
  name: 'theme-script',
  transformIndexHtml: () => [{ tag: 'script', children: themeInitScript(THEME), injectTo: 'head' }]
};

// Static single-page build → dist/ (uploaded as-is to the Cloudflare Pages
// project "openteacher"). No router, no SSR: content ships in the bundle.
export default defineConfig({
  plugins: [svelte(), themeScript, offline('dist')],
  // Two pages: the app, and the Canon Explorer over the school DB
  // (canon/index.html → dist/canon/, DB at public/canon/canon.json).
  build: {
    outDir: 'dist',
    rollupOptions: { output: {
      // Ten characters, not Vite's eight: the edge holds the HTML fallback under some eight-character URLs of 2026-12-31.
      entryFileNames: 'assets/[name]-[hash:10].js', chunkFileNames: 'assets/[name]-[hash:10].js', assetFileNames: 'assets/[name]-[hash:10][extname]'
    }, input: {
      main: fileURLToPath(new URL('./index.html', import.meta.url)),
      canon: fileURLToPath(new URL('./canon/index.html', import.meta.url))
    } }
  }
});
