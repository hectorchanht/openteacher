import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

// Static single-page build → dist/ (uploaded as-is to the Cloudflare Pages
// project "openteacher"). No router, no SSR: content ships in the bundle.
export default defineConfig({
  plugins: [svelte()],
  // Two pages: the app, and the Canon Explorer over the school DB
  // (canon/index.html → dist/canon/, DB at public/canon/canon.json).
  build: {
    outDir: 'dist',
    rollupOptions: { input: {
      main: fileURLToPath(new URL('./index.html', import.meta.url)),
      canon: fileURLToPath(new URL('./canon/index.html', import.meta.url))
    } }
  }
});
