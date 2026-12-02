import * as THREE from 'three';
import { config } from './config';
import { EARTH_RADIUS_KM, latLonToVector3, type LatLon } from './geo';
import { Marker } from './markers';

// The end-of-round view: the camera pulls back until the target and every
// runner fit on screen, with a dashed line from each runner to the target, a
// pin on the target and a distance chip on each runner.

export interface RevealEntry extends LatLon {
  html: string; // the runner's chip: their face and distance
  isMe: boolean;
}

const CAMERA_SECONDS = 2;
const NORTH = new THREE.Vector3(0, 1, 0);
const PIN =
  '<svg width="30" height="36" viewBox="0 0 24 30" role="img" aria-label="Target"><path d="M12 29s-10-9-10-16.5a10 10 0 0 1 20 0C22 20 12 29 12 29z" fill="#f25d82" stroke="#ffffff" stroke-width="2"></path><circle cx="12" cy="12" r="4" fill="#ffffff"></circle></svg>';

export class Reveal {
  // 0 as the camera leaves the player, 1 once it has settled on the overview.
  progress = 0;

  private lines = new THREE.Group();
  private lineMaterial: THREE.LineDashedMaterial;
  private markers: { marker: Marker; point: THREE.Vector3 }[] = [];
  private time = 0;
  private startDirection = new THREE.Vector3();
  private startDistance = 0;
  private startRotation = new THREE.Quaternion();
  private swing = new THREE.Quaternion(); // rotates startDirection onto the final direction
  private endDistance = 0;
  private endRotation = new THREE.Quaternion();

  // `targetHtml` is the label over the pin. `viewAspect` is the width / height
  // of the part of the screen that everything has to fit in.
  constructor(
    private scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    target: LatLon,
    targetHtml: string,
    entries: RevealEntry[],
    viewAspect: number,
  ) {
    const R = config.globeRadius;
    const targetDir = latLonToVector3(target.lat, target.lon);
    const runnerDirs = entries.map((e) => latLonToVector3(e.lat, e.lon));
    const dirs = [targetDir, ...runnerDirs];

    // Camera: look at the globe from above the point half-way between the
    // target and the middle of the runners, far enough out that the farthest
    // point is this side of the horizon and in frame. (Points too far apart
    // for that end up behind the globe; their markers are shown faded.)
    const center = runnerDirs.reduce((sum, d) => sum.add(d), new THREE.Vector3()).normalize().add(targetDir);
    if (center.length() < 0.01) center.copy(targetDir);
    center.normalize();
    const spread = Math.max(...dirs.map((d) => d.angleTo(center)));
    const halfHeight = THREE.MathUtils.degToRad(camera.fov / 2);
    const halfFov = Math.min(halfHeight, Math.atan(Math.tan(halfHeight) * viewAspect)); // the narrower way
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
    end.up.copy(Math.abs(center.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : NORTH); // north up, except over a pole
    end.lookAt(0, 0, 0);
    this.endRotation.copy(end.quaternion);

    // A dashed line along the surface from each runner to the target.
    const dash = distance * 0.012;
    this.lineMaterial = new THREE.LineDashedMaterial({ color: 0x292929, dashSize: dash, gapSize: dash });
    for (const from of runnerDirs) {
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
        points.push(point.multiplyScalar(R + 0.15));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), this.lineMaterial);
      line.computeLineDistances(); // dashes need these
      this.lines.add(line);
    }
    scene.add(this.lines);

    // The chips go on first so that the pin and its label end up on top.
    entries.forEach((entry, i) => {
      const marker = new Marker(`distance centered${entry.isMe ? ' me' : ''}`);
      marker.setHtml(`<div>${entry.html}</div>`);
      this.markers.push({ marker, point: runnerDirs[i].clone().multiplyScalar(R) });
    });
    const pin = new Marker('target');
    pin.setHtml(`<div><span>${targetHtml}</span>${PIN}</div>`);
    this.markers.push({ marker: pin, point: targetDir.clone().multiplyScalar(R) });
  }

  // Glides the camera from where it was to the overview and keeps the markers in place.
  update(camera: THREE.PerspectiveCamera, dt: number) {
    this.time += dt;
    this.progress = THREE.MathUtils.smootherstep(this.time / CAMERA_SECONDS, 0, 1);
    const partSwing = new THREE.Quaternion().slerp(this.swing, this.progress);
    camera.position
      .copy(this.startDirection)
      .applyQuaternion(partSwing)
      .multiplyScalar(THREE.MathUtils.lerp(this.startDistance, this.endDistance, this.progress));
    camera.quaternion.slerpQuaternions(this.startRotation, this.endRotation, this.progress);
    camera.updateMatrixWorld();
    for (const { marker, point } of this.markers) marker.place(point, camera, true);
  }

  // Real-world metres per screen pixel at the middle of the view, for the map
  // scale. `viewHeight` is the height in pixels that the camera's field of view covers.
  metresPerPixel(camera: THREE.PerspectiveCamera, viewHeight: number): number {
    const toSurface = camera.position.length() - config.globeRadius;
    const unitsPerPixel = (2 * toSurface * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / viewHeight;
    return (unitsPerPixel / config.globeRadius) * EARTH_RADIUS_KM * 1000;
  }

  dispose() {
    this.scene.remove(this.lines);
    for (const line of this.lines.children as THREE.Line[]) line.geometry.dispose();
    this.lineMaterial.dispose();
    for (const { marker } of this.markers) marker.remove();
  }
}
