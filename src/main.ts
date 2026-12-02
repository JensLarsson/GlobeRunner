import * as THREE from 'three';
import { createAvatar, loadAvatarModel, randomFace } from './avatar';
import { config } from './config';
import { updateFollowCamera } from './followCamera';
import { headingDeg, vector3ToLatLon } from './geo';
import { createGlobe } from './globe';
import { input } from './input';
import { Player } from './player';
import { createTestPins, nearestTestPin } from './testPins';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1026);
const camera = new THREE.PerspectiveCamera(config.camera.fov, 1, 0.1, 2000);

// Lighting: soft fill everywhere plus a "sun" that stays above the player, so
// the part of the globe you can see is always lit and dims toward the horizon.
scene.add(new THREE.AmbientLight(0xffffff, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
scene.add(sun);

scene.add(createStars());
const [globe] = await Promise.all([createGlobe(renderer), loadAvatarModel()]);
scene.add(globe);

// Start in central Europe, facing north, with a random face.
const player = new Player(createAvatar(0xff5a5f, randomFace()), 48, 8);
scene.add(player.object);

const testPins = createTestPins();
scene.add(testPins);
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyP') testPins.visible = !testPins.visible;
});

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const debug = document.getElementById('debug')!;
const timer = new THREE.Timer();
timer.connect(document); // pauses the timer while the tab is hidden

renderer.setAnimationLoop((time) => {
  timer.update(time);
  const dt = Math.min(timer.getDelta(), 0.1); // never simulate more than 100 ms in one step

  player.step(input.move, input.turn, dt);
  updateFollowCamera(camera, player, dt);
  sun.position.copy(player.up).multiplyScalar(100).addScaledVector(player.forward, -40);
  updateDebugText();

  renderer.render(scene, camera);
});

function updateDebugText() {
  const here = vector3ToLatLon(player.position);
  const lat = `${Math.abs(here.lat).toFixed(1)}°${here.lat >= 0 ? 'N' : 'S'}`;
  const lon = `${Math.abs(here.lon).toFixed(1)}°${here.lon >= 0 ? 'E' : 'W'}`;
  const heading = headingDeg(player.up, player.forward);
  const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(heading / 45) % 8];
  const pin = nearestTestPin(here);
  debug.textContent =
    `${lat}  ${lon}   heading ${compass} (${heading.toFixed(0)}°)\n` +
    `nearest pin: ${pin.name}, ${pin.km.toFixed(0)} km`;
}

function createStars(): THREE.Points {
  const positions: number[] = [];
  for (let i = 0; i < 1500; i++) {
    const p = new THREE.Vector3().randomDirection().multiplyScalar(900);
    positions.push(p.x, p.y, p.z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false }));
}
