import * as THREE from 'three';
import { config } from './config';
import { greatCircleKm, latLonToVector3, type LatLon } from './geo';
import { createLabel } from './label';

// Slice-1 test aid: pins at well-known places, to check that the texture,
// the lat/lon helpers and the distance maths all agree. Toggle with P.

const PLACES: (LatLon & { name: string })[] = [
  { name: 'London', lat: 51.5074, lon: -0.1278 },
  { name: 'Cairo', lat: 30.0444, lon: 31.2357 },
  { name: 'Cape Town', lat: -33.9249, lon: 18.4241 },
  { name: 'New York', lat: 40.7128, lon: -74.006 },
  { name: 'Rio de Janeiro', lat: -22.9068, lon: -43.1729 },
  { name: 'Tokyo', lat: 35.6762, lon: 139.6503 },
  { name: 'Sydney', lat: -33.8688, lon: 151.2093 },
  { name: 'Honolulu', lat: 21.3069, lon: -157.8583 },
  { name: '0°N 0°E', lat: 0, lon: 0 },
];

export function createTestPins(): THREE.Group {
  const group = new THREE.Group();
  const geometry = new THREE.ConeGeometry(0.25, 1.2, 12).rotateX(Math.PI).translate(0, 0.6, 0); // tip at the origin
  const material = new THREE.MeshLambertMaterial({ color: 0xe53935 });

  for (const place of PLACES) {
    const pin = new THREE.Mesh(geometry, material);
    latLonToVector3(place.lat, place.lon, config.globeRadius, pin.position);
    pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pin.position.clone().normalize());
    const label = createLabel(place.name, 0.6);
    label.position.y = 1.7;
    pin.add(label);
    group.add(pin);
  }
  return group;
}

export function nearestTestPin(from: LatLon): { name: string; km: number } {
  return PLACES.map((p) => ({ name: p.name, km: greatCircleKm(from, p) })).reduce((a, b) => (a.km < b.km ? a : b));
}
