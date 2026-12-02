import * as THREE from 'three';
import { config } from './config';
import { hazeShader, hazeUniforms } from './sky';

// The Earth is painted at startup into an equirectangular canvas (x = longitude,
// y = latitude) from the country outlines in public/data/world.json, then
// wrapped around a sphere. To use an image instead, load it with TextureLoader
// in createGlobe; any equirectangular map lines up the same way.
//
// The look is soft and toy-like: land in a few close greens (neighbouring
// countries never share one) with thin darker borders between countries and
// a darker edge along the coast, and water that is light near the shore and
// deeper teal in open ocean. No grid.

type Ring = number[]; // flat [lon, lat, lon, lat, ...]
type Polygon = Ring[]; // outer ring followed by holes
interface World {
  countries: { c: number; polys: Polygon[] }[]; // c = 0 marks the ice sheets
  lakes: Polygon[];
}

const DEEP_WATER = '#4aaac3';
const SHALLOW_WATER = '#6ccdd8';
// One per value of a country's colour index c (1-7), a little lighter or
// darker than each other, so neighbours stand apart without looking busy.
const LAND = ['#74d3a1', '#6ccb98', '#7cd9a8', '#68c593', '#78d6a4', '#70cf9c', '#80dcab'];
const ICE = '#e3f5ee';
const COAST = '#56bf8c';
const BORDER = '#4a8c6c';
const BORDER_WIDTH = 0.06; // degrees; about 1.4 px of an 8192-wide map

type Point = [number, number];

// How far the light shallows reach out from the coast, in pixels of a
// 1024-wide map (about 0.35° each). Bigger = wider, softer shallows.
const SHALLOWS_BLUR = 7;

// Adds a ring to the current path. With `skipSeam`, edges lying on the map
// border (where polygons are cut at 180° or the pole) are left out so they
// don't show up as fake coastlines.
function traceRing(ctx: CanvasRenderingContext2D, ring: Ring, skipSeam: boolean) {
  const onSeam = (i: number) => Math.abs(ring[i]) === 180 || Math.abs(ring[i + 1]) === 90;
  ctx.moveTo(ring[0], ring[1]);
  for (let i = 2; i < ring.length; i += 2) {
    if (skipSeam && onSeam(i) && onSeam(i - 2)) ctx.moveTo(ring[i], ring[i + 1]);
    else ctx.lineTo(ring[i], ring[i + 1]);
  }
}

function tracePolygons(ctx: CanvasRenderingContext2D, polys: Polygon[], skipSeam = false) {
  for (const poly of polys) for (const ring of poly) traceRing(ctx, ring, skipSeam);
}

// Adds the borders between countries to the current path: the edges that
// two countries share (the outlines meet point for point), leaving out the
// coastlines. Runs of shared edges are joined into lines so corners are smooth.
function traceBorders(ctx: CanvasRenderingContext2D, world: World) {
  const key = (a: Point, b: Point) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? `${a}|${b}` : `${b}|${a}`);
  const edges = (visit: (a: Point, b: Point, country: number) => void) =>
    world.countries.forEach((country, i) => {
      for (const poly of country.polys)
        for (const ring of poly)
          for (let j = 2; j < ring.length; j += 2) visit([ring[j - 2], ring[j - 1]], [ring[j], ring[j + 1]], i);
    });

  const owner = new Map<string, number>(); // edge -> first country seen with it
  const shared = new Set<string>();
  edges((a, b, country) => {
    const k = key(a, b);
    const first = owner.get(k);
    if (first === undefined) owner.set(k, country);
    else if (first !== country) shared.add(k);
  });

  let last: Point | null = null; // where the current line ends
  edges((a, b) => {
    const k = key(a, b);
    if (!shared.delete(k)) return; // not a border, or drawn already
    if (!last || last[0] !== a[0] || last[1] !== a[1]) ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    last = b;
  });
}

// Makes ctx draw in degrees: x = lon (-180..180), y = lat (90 at the top).
function useDegrees(ctx: CanvasRenderingContext2D, width: number) {
  ctx.setTransform(width / 360, 0, 0, -width / 360, width / 2, width / 4);
}

// A small map of the water alone: deep teal far from land, lighter toward
// the coast. Made by blurring a land mask, so the shallows fade smoothly.
function paintWater(world: World): HTMLCanvasElement {
  const width = 1024;
  const height = width / 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  useDegrees(ctx, width);
  ctx.fillStyle = '#000';
  ctx.fillRect(-180, -90, 360, 180);
  ctx.fillStyle = '#fff';
  for (const country of world.countries) {
    ctx.beginPath();
    tracePolygons(ctx, country.polys);
    ctx.fill('evenodd');
  }
  ctx.fillStyle = '#000';
  ctx.beginPath();
  tracePolygons(ctx, world.lakes);
  ctx.fill('evenodd');

  const image = ctx.getImageData(0, 0, width, height);
  const land = new Float32Array(width * height);
  for (let i = 0; i < land.length; i++) land[i] = image.data[i * 4] / 255;
  blur(land, width, height, SHALLOWS_BLUR);

  const deep = hexBytes(DEEP_WATER);
  const shallow = hexBytes(SHALLOW_WATER);
  for (let i = 0; i < land.length; i++) {
    // At the coast the blurred mask is about 0.5; out at sea it falls to 0.
    const t = Math.pow(Math.min(land[i] * 2, 1), 0.6);
    for (let c = 0; c < 3; c++) image.data[i * 4 + c] = deep[c] + (shallow[c] - deep[c]) * t;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// '#rrggbb' as [r, g, b] bytes, as the canvas stores them.
function hexBytes(hex: string): number[] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

// Three box blurs in each direction, which is close to a Gaussian blur.
// Rows wrap around (the map is continuous at 180°); columns stop at the poles.
function blur(values: Float32Array, width: number, height: number, radius: number) {
  const span = radius * 2 + 1;
  const line = new Float32Array(Math.max(width, height));
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += values[row + ((k + width) % width)];
      for (let x = 0; x < width; x++) {
        line[x] = sum / span;
        sum += values[row + ((x + radius + 1) % width)] - values[row + ((x - radius + width) % width)];
      }
      values.set(line.subarray(0, width), row);
    }
    for (let x = 0; x < width; x++) {
      const at = (y: number) => values[Math.min(Math.max(y, 0), height - 1) * width + x];
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += at(k);
      for (let y = 0; y < height; y++) {
        line[y] = sum / span;
        sum += at(y + radius + 1) - at(y - radius);
      }
      for (let y = 0; y < height; y++) values[y * width + x] = line[y];
    }
  }
}

function paintEarth(world: World, width: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = width / 2;
  const ctx = canvas.getContext('2d')!;
  ctx.lineJoin = 'round';
  ctx.imageSmoothingQuality = 'high';

  const water = paintWater(world);
  ctx.drawImage(water, 0, 0, canvas.width, canvas.height);

  // Coast edge: drawn along every outline before the land goes on top, so
  // only the half lying on the water stays visible. Edges between two
  // countries are covered by both of them.
  useDegrees(ctx, width);
  ctx.strokeStyle = COAST;
  ctx.beginPath();
  for (const country of world.countries) tracePolygons(ctx, country.polys, true);
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 0.24;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Land. The thin stroke in the same colour closes the hairline gaps that
  // anti-aliasing leaves between neighbouring countries.
  ctx.lineWidth = 0.05;
  for (const country of world.countries) {
    ctx.fillStyle = ctx.strokeStyle = country.c === 0 ? ICE : LAND[(country.c - 1) % LAND.length];
    ctx.beginPath();
    tracePolygons(ctx, country.polys);
    ctx.fill('evenodd');
    ctx.stroke();
  }

  // Borders between countries: a faint wide line under a thin one, so they
  // read clearly up close without looking hard-edged.
  ctx.strokeStyle = BORDER;
  ctx.beginPath();
  traceBorders(ctx, world);
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = BORDER_WIDTH * 2;
  ctx.stroke();
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = BORDER_WIDTH;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Lakes: the same water, with a thin coast edge.
  ctx.save();
  ctx.beginPath();
  tracePolygons(ctx, world.lakes);
  ctx.clip('evenodd');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(water, 0, 0, canvas.width, canvas.height);
  ctx.restore();
  ctx.strokeStyle = COAST;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 0.12;
  ctx.beginPath();
  tracePolygons(ctx, world.lakes, true);
  ctx.stroke();
  ctx.globalAlpha = 1;

  return canvas;
}

// The globe ignores the scene's lights. It is shaded by a soft light fixed
// relative to the camera (from the upper right, slightly in front), so it
// always looks the same however you face, plus a faint clay-like mottle and
// the horizon haze from sky.ts.
function createGlobeMaterial(texture: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...hazeUniforms(),
      map: { value: texture },
      lightDirection: { value: new THREE.Vector3(0.3, 0.6, 0.75).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPosition;
      varying vec3 vViewNormal;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPosition = world.xyz;
        vViewNormal = normalMatrix * normal;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform vec3 lightDirection; // in view space, pointing toward the light
      varying vec2 vUv;
      varying vec3 vWorldPosition;
      varying vec3 vViewNormal;
      ${hazeShader}

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1) * 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      // Smooth value noise, 0..1.
      float noise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
              mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
              mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
          f.z);
      }

      void main() {
        vec3 color = texture2D(map, vUv).rgb;
        float light = max(dot(normalize(vViewNormal), lightDirection), 0.0);
        float mottle = noise(vWorldPosition * 1.2) * 0.6 + noise(vWorldPosition * 3.1) * 0.4;
        color *= mix(0.8, 1.04, light) * (0.96 + 0.08 * mottle);

        vec3 dir = normalize(vWorldPosition - cameraPosition);
        vec3 hazy = mix(toSRGB(color), hazeColor, groundHaze(degreesFromEdge(dir)));
        gl_FragColor = vec4(toLinear(hazy), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

// Returns the globe and the flat map it is wrapped in (the mini-map draws from it).
export async function createGlobe(
  renderer: THREE.WebGLRenderer,
): Promise<{ globe: THREE.Mesh; map: HTMLCanvasElement }> {
  const world: World = await (await fetch('data/world.json')).json();
  const width = Math.min(config.textureWidth, renderer.capabilities.maxTextureSize);

  const map = paintEarth(world, width);
  const texture = new THREE.CanvasTexture(map);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const globe = new THREE.Mesh(new THREE.SphereGeometry(config.globeRadius, 128, 64), createGlobeMaterial(texture));
  return { globe, map };
}
