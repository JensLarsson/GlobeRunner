import * as THREE from 'three';
import { config } from './config';

// The Earth is painted at startup into an equirectangular canvas (x = longitude,
// y = latitude) from the country outlines in public/data/world.json, then
// wrapped around a sphere. To use an image instead, load it with TextureLoader
// in createGlobe; any equirectangular map lines up the same way.

type Ring = number[]; // flat [lon, lat, lon, lat, ...]
type Polygon = Ring[]; // outer ring followed by holes
interface World {
  countries: { c: number; polys: Polygon[] }[];
  lakes: Polygon[];
}

const OCEAN = '#3a7fc4';
const GRID = 'rgba(255, 255, 255, 0.13)';
const BORDER = 'rgba(40, 60, 50, 0.55)';
const ICE = '#f1f5f7';
// Indexed by the country's map colour (1-7); neighbours never share one.
const LAND = ['', '#8fcf7a', '#f4d77a', '#f0a66e', '#7fd0b8', '#f2a9b8', '#c3aee6', '#e3d3ac'];

// Adds a ring to the current path. With `skipSeam`, edges lying on the map
// border (where polygons are cut at 180° or the pole) are left out so they
// don't show up as fake borders.
function traceRing(ctx: CanvasRenderingContext2D, ring: Ring, skipSeam: boolean) {
  const onSeam = (i: number) => Math.abs(ring[i]) === 180 || Math.abs(ring[i + 1]) === 90;
  ctx.moveTo(ring[0], ring[1]);
  for (let i = 2; i < ring.length; i += 2) {
    if (skipSeam && onSeam(i) && onSeam(i - 2)) ctx.moveTo(ring[i], ring[i + 1]);
    else ctx.lineTo(ring[i], ring[i + 1]);
  }
}

function paintEarth(world: World, width: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = width / 2;
  const ctx = canvas.getContext('2d')!;

  // Draw in degrees: x = lon (-180..180), y = lat (90 at the top).
  ctx.setTransform(width / 360, 0, 0, -width / 360, width / 2, width / 4);
  ctx.lineJoin = 'round';

  ctx.fillStyle = OCEAN;
  ctx.fillRect(-180, -90, 360, 180);

  // Grid lines every 15°, visible on the ocean only.
  ctx.strokeStyle = GRID;
  ctx.lineWidth = 0.12;
  ctx.beginPath();
  for (let lon = -180; lon <= 180; lon += 15) ctx.rect(lon, -90, 0, 180);
  for (let lat = -75; lat <= 75; lat += 15) ctx.rect(-180, lat, 360, 0);
  ctx.stroke();

  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 0.1;
  for (const country of world.countries) {
    ctx.fillStyle = country.c === 0 ? ICE : LAND[country.c];
    ctx.beginPath();
    for (const poly of country.polys) for (const ring of poly) traceRing(ctx, ring, false);
    ctx.fill('evenodd');
    ctx.beginPath();
    for (const poly of country.polys) for (const ring of poly) traceRing(ctx, ring, true);
    ctx.stroke();
  }

  ctx.fillStyle = OCEAN;
  ctx.beginPath();
  for (const poly of world.lakes) for (const ring of poly) traceRing(ctx, ring, false);
  ctx.fill('evenodd');
  ctx.stroke();

  return canvas;
}

export async function createGlobe(renderer: THREE.WebGLRenderer): Promise<THREE.Mesh> {
  const world: World = await (await fetch('data/world.json')).json();
  const width = Math.min(config.textureWidth, renderer.capabilities.maxTextureSize);

  const texture = new THREE.CanvasTexture(paintEarth(world, width));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  return new THREE.Mesh(
    new THREE.SphereGeometry(config.globeRadius, 128, 64),
    new THREE.MeshLambertMaterial({ map: texture }),
  );
}
