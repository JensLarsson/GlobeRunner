import * as THREE from 'three';
import { config } from './config';

// HTML elements pinned to points in the 3D world: name tags, the target pin
// and the distance chips. They live in #markers and are moved every frame.

const layer = document.getElementById('markers')!;
const toPoint = new THREE.Vector3();
const nearest = new THREE.Vector3();
const onScreen = new THREE.Vector3();

export class Marker {
  private el = document.createElement('div');
  private content = '';

  // `className` picks the look and the anchor (see "Markers" in style.css).
  constructor(className: string) {
    this.el.className = `marker ${className}`;
    layer.append(this.el);
  }

  setClass(name: string, on: boolean) {
    this.el.classList.toggle(name, on);
  }

  setHtml(html: string) {
    if (html === this.content) return;
    this.content = html;
    this.el.innerHTML = html;
  }

  // Moves the marker over `point` (world space). While the globe is in the
  // way the marker is hidden, or with `fadeBehind` shown faded instead. The
  // camera's world matrix must be up to date.
  place(point: THREE.Vector3, camera: THREE.Camera, fadeBehind = false) {
    // The closest the line of sight comes to the globe's centre.
    toPoint.subVectors(point, camera.position);
    const t = THREE.MathUtils.clamp(-camera.position.dot(toPoint) / toPoint.lengthSq(), 0, 1);
    const blocked = nearest.copy(camera.position).addScaledVector(toPoint, t).length() < config.globeRadius * 0.99;

    onScreen.copy(point).project(camera);
    this.el.hidden = (blocked && !fadeBehind) || onScreen.z > 1;
    this.el.classList.toggle('behind', blocked);
    if (this.el.hidden) return;
    const x = ((onScreen.x + 1) / 2) * window.innerWidth;
    const y = ((1 - onScreen.y) / 2) * window.innerHeight;
    this.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }

  remove() {
    this.el.remove();
  }
}
