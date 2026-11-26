import { defineConfig } from 'vite';

// BASE_PATH is set by the GitHub Pages workflow (e.g. "/Gradiverse/").
// Locally, and once a custom domain is set up, the site is served from "/".
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  build: {
    target: 'es2022',
    // The three.js chunk alone is ~560 kB (~140 kB gzip); warn only above that.
    chunkSizeWarningLimit: 600,
    // three.js is big on its own; keep it in a dedicated, long-cached chunk.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules[\\/]three/ }],
        },
      },
    },
  },
});
