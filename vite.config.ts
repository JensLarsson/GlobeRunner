import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works both locally and on GitHub Pages,
  // where the site is served from a subpath (https://<user>.github.io/GlobeRunner/).
  // Load runtime assets with relative URLs (e.g. fetch('data/world.json')) or
  // import.meta.env.BASE_URL — never with a leading slash.
  base: './',
});
