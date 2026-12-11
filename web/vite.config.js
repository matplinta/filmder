// Vite builds the Svelte front end from web/ into web/dist, which the Node server serves.
// In development (`npm run dev:web`) API calls are proxied to the Node server.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// The API server's port. PORT from the shell lets the dev proxy follow a server started on
// another port (e.g. `PORT=8095 npm run dev:web`); .env is not read here, so a PORT set only
// there needs the same value given on this command line too.
const apiPort = process.env.PORT || 8080;

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  // All Svelte options live here; there is no separate svelte.config.js.
  plugins: [svelte({ configFile: false })],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': `http://localhost:${apiPort}`,
    },
  },
});
