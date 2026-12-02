# Globe Runner

A browser game built with [three.js](https://threejs.org/) and [Vite](https://vite.dev/): run across a 3D globe to find the places the prompts ask for.

**Play:** https://jenslarsson.github.io/GlobeRunner/

## Controls

- **W / S** or **↑ / ↓**: run
- **A / D** or **← / →**: turn
- **P**: toggle test pins

## Multiplayer

Online play runs on [Playroom Kit](https://docs.joinplayroom.com), set up in [src/multiplayer.ts](src/multiplayer.ts). The game opens on Playroom's lobby, where each player picks a name, a colour and a face, and the host presses Launch. For now everyone joins room `AAAA` (`multiplayer.roomCode` in [src/config.ts](src/config.ts)). Rooms are independent, so several can run at once. A `#r=` room in the URL, which Playroom's invite links add, takes precedence over the code.

Each client sends its position and heading 15 times a second and draws the other players slightly in the past (`interpolationDelay`), interpolating between the updates it receives.

Set `multiplayer.gameId` to the game's ID from the [Playroom dev portal](https://dev.joinplayroom.com). Without one, Playroom still works but warns that it may limit daily players.

To try it locally, open the dev server in two tabs. Playroom keeps each tab's player in session storage, so open a new tab rather than duplicating one.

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
