import * as THREE from 'three';
import { config } from './config';
import { latLonToVector3, northAt } from './geo';

// A character standing on the globe. Its pose is fully described by
// `position` (on the surface) and `forward` (unit vector along the surface).

const basis = new THREE.Matrix4();
const side = new THREE.Vector3();

export class Player {
  readonly object = new THREE.Group();
  readonly position = new THREE.Vector3();
  readonly up = new THREE.Vector3();
  readonly forward = new THREE.Vector3();
  private hop = 0; // phase of the current hop, 0..π

  // `model` should have its feet at its origin and face +Z (see createAvatar).
  constructor(private model: THREE.Object3D, lat: number, lon: number) {
    latLonToVector3(lat, lon, config.globeRadius, this.position);
    this.up.copy(this.position).normalize();
    northAt(this.up, this.forward);
    this.object.add(model);
    this.updateObject();
  }

  // `move` and `turn` are -1..1 (turn: +1 = right).
  step(move: number, turn: number, dt: number) {
    // Turn: spin `forward` around the surface normal.
    this.forward.applyAxisAngle(this.up, -turn * config.turnSpeed * dt);

    // Move in a straight line on the tangent plane, then snap back to the surface.
    this.position.addScaledVector(this.forward, move * config.runSpeed * dt);
    this.position.setLength(config.globeRadius);
    this.up.copy(this.position).normalize();

    // The normal has tilted a little, so flatten `forward` onto the new tangent plane.
    this.forward.addScaledVector(this.up, -this.forward.dot(this.up)).normalize();

    this.updateObject();
    this.animate(move !== 0, dt);
  }

  // Puts the player at a pose that came from elsewhere, such as the network.
  // `up` and `forward` must be unit vectors at right angles to each other.
  setPose(up: THREE.Vector3, forward: THREE.Vector3, moving: boolean, dt: number) {
    this.up.copy(up);
    this.position.copy(up).multiplyScalar(config.globeRadius);
    this.forward.copy(forward);
    this.updateObject();
    this.animate(moving, dt);
  }

  // The model has no animations of its own, so it hops while moving and
  // finishes the hop it is in when it stops.
  private animate(moving: boolean, dt: number) {
    if (moving || this.hop > 0) {
      this.hop += Math.PI * config.hopsPerSecond * dt;
      if (this.hop >= Math.PI) this.hop = moving ? this.hop - Math.PI : 0;
    }
    this.model.position.y = Math.sin(this.hop) * config.hopHeight;
  }

  // Place the object: local +Y along the surface normal, local +Z along `forward`.
  private updateObject() {
    side.crossVectors(this.up, this.forward);
    basis.makeBasis(side, this.up, this.forward);
    this.object.quaternion.setFromRotationMatrix(basis);
    this.object.position.copy(this.position);
  }
}
