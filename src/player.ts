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

  constructor(color: THREE.ColorRepresentation, lat: number, lon: number) {
    latLonToVector3(lat, lon, config.globeRadius, this.position);
    this.up.copy(this.position).normalize();
    northAt(this.up, this.forward);

    // Placeholder body: a capsule with its feet at the origin and a visor on
    // the front (+Z) so the facing direction is visible.
    const h = config.playerHeight;
    const r = h * 0.28;
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(r, h - 2 * r, 6, 16),
      new THREE.MeshLambertMaterial({ color }),
    );
    body.position.y = h / 2;
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(r * 1.2, r * 0.45, r * 0.5),
      new THREE.MeshLambertMaterial({ color: 0x1a1a2e }),
    );
    visor.position.set(0, h * 0.72, r * 0.85);
    this.object.add(body, visor);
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
  }

  // Place the mesh: local +Y along the surface normal, local +Z along `forward`.
  private updateObject() {
    side.crossVectors(this.up, this.forward);
    basis.makeBasis(side, this.up, this.forward);
    this.object.quaternion.setFromRotationMatrix(basis);
    this.object.position.copy(this.position);
  }
}
