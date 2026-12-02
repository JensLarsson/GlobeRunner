# Globe Runner

A browser game built with [three.js](https://threejs.org/) and [Vite](https://vite.dev/): run across a 3D globe to find the places the prompts ask for.

**Play:** https://jenslarsson.github.io/GlobeRunner/

## Controls

- **W / S** or **↑ / ↓**: run
- **A / D** or **← / →**: turn
- **P**: toggle test pins

## Development

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev       # start the dev server
npm run build     # type-check and build to dist/
npm run preview   # serve the production build locally
```

## Deployment

Every push to `main` builds the site and publishes `dist/` to GitHub Pages via [.github/workflows/deploy.yml](.github/workflows/deploy.yml). Pull requests run the build as a check without deploying.

The site is served from a subpath (`/GlobeRunner/`), so [vite.config.ts](vite.config.ts) uses a relative `base`. Load runtime assets from `public/` with relative URLs (`fetch('data/world.json')`) or `import.meta.env.BASE_URL`, never with a leading `/`.

## Data

Country and lake outlines in `public/data/world.json` come from [Natural Earth](https://www.naturalearthdata.com/) (public domain), converted with [tools/build-world.mjs](tools/build-world.mjs).
