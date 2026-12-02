import * as THREE from 'three';
import { createAvatar, loadAvatarModel } from './avatar';
import { config } from './config';
import { updateFollowCamera } from './followCamera';
import { Game, type Contestant } from './game';
import { headingDeg, vector3ToLatLon } from './geo';
import { createGlobe } from './globe';
import { input } from './input';
import { joystick } from './joystick';
import { Multiplayer, joinRoom } from './multiplayer';
import { Player } from './player';
import { createSky } from './sky';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(config.camera.fov, 1, 0.1, 2000);

// Lighting: soft fill everywhere plus a "sun" that shines from the camera's
// side of the globe, so whatever is on screen is lit.
scene.add(new THREE.AmbientLight(0xffffff, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
scene.add(sun);

scene.add(createSky());
// Playroom's lobby is up while the globe loads; this goes on once the host launches.
const [globe, , profile] = await Promise.all([
  createGlobe(renderer),
  loadAvatarModel(),
  joinRoom(config.multiplayer.roomCode),
]);
scene.add(globe);

// The local player: starts in central Europe, facing north, in the colour and
// with the face picked in the lobby. Starts are scattered a few degrees so
// players don't all stand inside each other.
const color = profile.color;
const player = new Player(
  createAvatar(color, profile.face),
  48 + (Math.random() - 0.5) * 6,
  8 + (Math.random() - 0.5) * 8,
);
scene.add(player.object);
const multiplayer = new Multiplayer(scene, player);

const me: Contestant = { name: 'You', color, player, ready: false, totalKm: 0 };
const game = new Game(scene, camera, [me], me);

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

  const canMove = game.playersCanMove;
  joystick.setVisible(canMove);
  player.step(canMove ? input.move : 0, canMove ? input.turn : 0, dt);
  multiplayer.update(dt);

  const gameHasCamera = game.update(dt);
  if (!gameHasCamera) updateFollowCamera(camera, player, dt);
  sun.position.copy(camera.position);
  updateDebugText();

  renderer.render(scene, camera);
});

function updateDebugText() {
  const here = vector3ToLatLon(player.position);
  const lat = `${Math.abs(here.lat).toFixed(1)}°${here.lat >= 0 ? 'N' : 'S'}`;
  const lon = `${Math.abs(here.lon).toFixed(1)}°${here.lon >= 0 ? 'E' : 'W'}`;
  const heading = headingDeg(player.up, player.forward);
  const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(heading / 45) % 8];
  debug.textContent = `${lat}  ${lon}   heading ${compass} (${heading.toFixed(0)}°)`;
}
