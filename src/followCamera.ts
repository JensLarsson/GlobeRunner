import * as THREE from 'three';
import { config } from './config';
import type { Player } from './player';

// Third-person camera: sits behind and above the player with its "up" along
// the surface normal, so the horizon stays level wherever you are on the globe.

const heading = new THREE.Vector3(); // the camera's own, lagging copy of player.forward
const target = new THREE.Vector3();

export function updateFollowCamera(camera: THREE.PerspectiveCamera, player: Player, dt: number) {
  const c = config.camera;

  // Ease toward the player's heading, then flatten onto the tangent plane.
  if (heading.lengthSq() === 0) heading.copy(player.forward);
  heading.lerp(player.forward, 1 - Math.exp(-c.turnLag * dt));
  heading.addScaledVector(player.up, -heading.dot(player.up));
  if (heading.lengthSq() < 1e-6) heading.copy(player.forward);
  heading.normalize();

  camera.position
    .copy(player.position)
    .addScaledVector(player.up, c.height)
    .addScaledVector(heading, -c.distance);
  camera.up.copy(player.up);
  camera.lookAt(target.copy(player.position).addScaledVector(heading, c.lookAhead));
}
