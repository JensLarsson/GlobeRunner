import type { LatLon } from './geo';

// The round mini-map shown while running: the flat Earth map around the
// player, north up. It is cut straight out of the painted map (x = longitude,
// y = latitude), so it gets stretched sideways near the poles.

const canvas = document.querySelector<HTMLCanvasElement>('#minimap canvas')!;
const ctx = canvas.getContext('2d')!;
const SPAN = 36; // degrees of latitude from top to bottom

export function drawMinimap(map: HTMLCanvasElement, at: LatLon) {
  const pxPerDegree = map.width / 360;
  // A degree of longitude is shorter away from the equator, so take more of them.
  const lonSpan = Math.min(360, SPAN / Math.max(0.1, Math.cos((at.lat * Math.PI) / 180)));
  const w = lonSpan * pxPerDegree;
  const h = SPAN * pxPerDegree;
  const x = (at.lon + 180) * pxPerDegree - w / 2;
  const y = (90 - at.lat) * pxPerDegree - h / 2;

  ctx.fillStyle = '#fff'; // past a pole
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // The map wraps around at 180°. Drawing it shifted a full turn either way
  // fills in whatever part of the cut-out hangs over that edge.
  for (const turn of [-map.width, 0, map.width]) {
    ctx.drawImage(map, x + turn, y, w, h, 0, 0, canvas.width, canvas.height);
  }
}
