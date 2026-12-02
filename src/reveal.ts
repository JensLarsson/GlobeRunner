import * as THREE from 'three';
import { config } from './config';
import { latLonToVector3, type LatLon } from './geo';
import { createLabel } from './label';

// The end-of-round view: a pin on the correct spot, a line from each player to
// it with their distance, and a camera that pulls back until everything fits.

export interface RevealEntry {
  position: THREE.Vector3; // where the player stopped
  text: string; // label shown above them, e.g. "You: 1,200 km"
  color: THREE.ColorRepresentation;
}

const CAMERA_SECONDS = 2;
const UP = new THREE.Vector3(0, 1, 0);

export class Reveal {
  readonly group = new THREE.Group();
  private time = 0;
  private startDirection = new THREE.Vector3();
  private startDistance = 0;
  private startRotation = new THREE.Quaternion();
  private swing = new THREE.Quaternion(); // rotates startDirection onto the final direction
  private endDistance = 0;
  private endRotation = new THREE.Quaternion();

  constructor(target: LatLon, entries: RevealEntry[], camera: THREE.PerspectiveCamera) {
    const R = config.globeRadius;
    const targetDir = latLonToVector3(target.lat, target.lon);
    const dirs = [targetDir, ...entries.map((e) => e.position.clone().normalize())];

    // Pin with its tip on the correct spot.
    const pin = new THREE.Mesh(
      new THREE.ConeGeometry(0.5, 2.4, 16).rotateX(Math.PI).translate(0, 1.2, 0),
      new THREE.MeshLambertMaterial({ color: 0xffd23f }),
    );
    pin.position.copy(targetDir).multiplyScalar(R);
    pin.quaternion.setFromUnitVectors(UP, targetDir);
    this.group.add(pin);

    // A line along the surface from each player to the pin, and a label above the player.
    entries.forEach((entry, i) => {
      const from = dirs[i + 1];
      const angle = from.angleTo(targetDir);
      const points: THREE.Vector3[] = [];
      for (let step = 0; step <= 64; step++) {
        const t = step / 64;
        const point =
          angle < 1e-4
            ? from.clone()
            : from
                .clone()
                .multiplyScalar(Math.sin((1 - t) * angle))
                .addScaledVector(targetDir, Math.sin(t * angle))
                .normalize();
        points.push(point.multiplyScalar(R + 0.2));
      }
      this.group.add(
        new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: entry.color })),
      );

      const label = createLabel(entry.text);
      label.position.copy(from).multiplyScalar(R + config.playerHeight + 1.5);
      this.group.add(label);
    });

    // Camera: look at the globe from above the middle of all the points, far
    // enough out that the farthest one is this side of the horizon and in frame.
    const center = dirs.reduce((sum, d) => sum.add(d), new THREE.Vector3());
    if (center.length() < 0.01) center.copy(targetDir);
    center.normalize();
    const spread = Math.max(...dirs.map((d) => d.angleTo(center)));
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    let distance = R * 1.3;
    for (; distance < R * 4.5; distance += R * 0.1) {
      const horizon = Math.acos(R / distance);
      const offAxis = Math.atan2(R * Math.sin(spread), distance - R * Math.cos(spread));
      if (spread < horizon - 0.25 && offAxis < halfFov * 0.55) break;
    }

    this.startDirection.copy(camera.position).normalize();
    this.startDistance = camera.position.length();
    this.startRotation.copy(camera.quaternion);
    this.swing.setFromUnitVectors(this.startDirection, center);
    this.endDistance = distance;
    const end = camera.clone();
    end.position.copy(center).multiplyScalar(distance);
    end.up.copy(Math.abs(center.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : UP); // north up, except over a pole
    end.lookAt(0, 0, 0);
    this.endRotation.copy(end.quaternion);
  }

  // Frees the GPU resources of the pin, lines and labels.
  dispose() {
    this.group.traverse((node) => {
      const { geometry, material } = node as Partial<THREE.Mesh<THREE.BufferGeometry, THREE.SpriteMaterial>>;
      geometry?.dispose();
      material?.map?.dispose();
      material?.dispose();
    });
  }

  // Glides the camera from where it was to the overview.
  updateCamera(camera: THREE.PerspectiveCamera, dt: number) {
    this.time += dt;
    const t = THREE.MathUtils.smootherstep(this.time / CAMERA_SECONDS, 0, 1);
    const partSwing = new THREE.Quaternion().slerp(this.swing, t);
    camera.position
      .copy(this.startDirection)
      .applyQuaternion(partSwing)
      .multiplyScalar(THREE.MathUtils.lerp(this.startDistance, this.endDistance, t));
    camera.quaternion.slerpQuaternions(this.startRotation, this.endRotation, t);
  }
}
