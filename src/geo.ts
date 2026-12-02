import { Vector3 } from 'three';

export const EARTH_RADIUS_KM = 6371;

export interface LatLon {
  lat: number; // degrees, +north
  lon: number; // degrees, +east
}

const DEG = Math.PI / 180;
const WORLD_NORTH = new Vector3(0, 1, 0);

// Globe orientation: +Y is the north pole, lat 0 / lon 0 is on +X, and
// lon 90°E is on -Z. This matches how three.js wraps an equirectangular
// texture around a SphereGeometry, so no extra rotation is needed.

export function latLonToVector3(lat: number, lon: number, radius = 1, out = new Vector3()): Vector3 {
  const cosLat = Math.cos(lat * DEG);
  return out.set(
    radius * cosLat * Math.cos(lon * DEG),
    radius * Math.sin(lat * DEG),
    -radius * cosLat * Math.sin(lon * DEG),
  );
}

export function vector3ToLatLon(v: Vector3): LatLon {
  return {
    lat: Math.asin(Math.max(-1, Math.min(1, v.y / v.length()))) / DEG,
    lon: Math.atan2(-v.z, v.x) / DEG,
  };
}

// Haversine distance along the Earth's surface, in km.
export function greatCircleKm(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLon = (b.lon - a.lon) * DEG;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Unit vector pointing north along the surface at `up` (undefined exactly at the poles).
export function northAt(up: Vector3, out = new Vector3()): Vector3 {
  return out.copy(WORLD_NORTH).addScaledVector(up, -up.y).normalize();
}

// Compass heading in degrees (0 = north, 90 = east) of a tangent direction.
export function headingDeg(up: Vector3, forward: Vector3): number {
  const north = northAt(up);
  const east = new Vector3().crossVectors(north, up);
  const deg = Math.atan2(forward.dot(east), forward.dot(north)) / DEG;
  return (deg + 360) % 360;
}
