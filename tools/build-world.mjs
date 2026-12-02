// One-off: converts Natural Earth (public domain) GeoJSON into the compact
// public/data/world.json that src/earthTexture.ts paints onto the globe.
//
// Source files (https://github.com/nvkelso/natural-earth-vector/tree/master/geojson):
//   ne_50m_admin_0_countries.geojson, ne_50m_lakes.geojson
//
// Usage: node tools/build-world.mjs <countries.geojson> <lakes.geojson>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const [countriesPath, lakesPath] = process.argv.slice(2);
const read = (p) => JSON.parse(readFileSync(p, 'utf8')).features;

// A ring becomes a flat [lon, lat, lon, lat, ...] array rounded to 0.01 degrees.
const ring = (r) => r.flatMap(([lon, lat]) => [Math.round(lon * 100) / 100, Math.round(lat * 100) / 100]);
const polygons = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((poly) => poly.map(ring));

const world = {
  // c = Natural Earth's 7-colour index (1-7): neighbouring countries never share one.
  // 0 marks the ice sheets (Antarctica, Greenland).
  countries: read(countriesPath).map((f) => ({
    c: ['ATA', 'GRL'].includes(f.properties.ADM0_A3) ? 0 : f.properties.MAPCOLOR7,
    polys: polygons(f.geometry),
  })),
  lakes: read(lakesPath)
    .filter((f) => f.properties.scalerank <= 1)
    .flatMap((f) => polygons(f.geometry)),
};

mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/world.json', JSON.stringify(world));
console.log(`${world.countries.length} countries, ${world.lakes.length} lakes`);
