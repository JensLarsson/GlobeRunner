import * as THREE from 'three';
import { createAvatar, loadAvatarModel } from './avatar';
import { config } from './config';
import { updateFollowCamera } from './followCamera';
import { Game } from './game';
import { createGlobe } from './globe';
import { input } from './input';
import { joystick } from './joystick';
import { Multiplayer, joinRoom } from './multiplayer';
import { Player } from './player';
import { createSky } from './sky';
import './style.css';
import * as ui from './ui';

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
const [{ globe, map }] = await Promise.all([createGlobe(renderer), loadAvatarModel()]);
scene.add(globe);

// ---- Camera framing ----

// Pixels at the bottom of the screen hidden by a sheet. The camera treats the
// area above them as its whole view, so the scene is centred in what is visible.
let inset = 0;

function frameCamera() {
  const width = window.innerWidth;
  const height = window.innerHeight - inset;
  camera.aspect = width / height;
  if (inset > 0) camera.setViewOffset(width, height, 0, 0, width, window.innerHeight);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

function setInset(pixels: number) {
  if (pixels === inset) return;
  inset = pixels;
  frameCamera();
}

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  frameCamera();
}
window.addEventListener('resize', resize);
resize();

// ---- Start screen: start a lobby, or join one with a code ----

// Set once the player is in a lobby.
let session: { player: Player; multiplayer: Multiplayer; game: Game } | undefined;
let joining = false;

async function enterLobby(code: string) {
  if (joining) return;
  joining = true;
  ui.showStartMessage(`Joining lobby ${code}…`);
  try {
    const profile = await joinRoom(code);
    // Everyone lands near the same spot, scattered so they don't stand inside each other.
    const player = new Player(
      createAvatar(profile.color, profile.face),
      config.spawn.lat + (Math.random() - 0.5) * 6,
      config.spawn.lon + (Math.random() - 0.5) * 8,
    );
    scene.add(player.object);
    const multiplayer = new Multiplayer(scene, player, profile);
    session = { player, multiplayer, game: new Game(scene, camera, multiplayer, map) };
  } catch (error) {
    console.error(error);
    joining = false;
    ui.showStartMessage('Could not join. Check your connection and try again.', true);
  }
}

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0 or 1, which look alike
ui.$('start-lobby').addEventListener('click', () => {
  enterLobby(Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join(''));
});
ui.$('join-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const code = ui.$<HTMLInputElement>('join-code').value.trim().toUpperCase();
  if (/^[A-Z0-9]{4}$/.test(code)) enterLobby(code);
  else ui.showStartMessage('A lobby code is 4 letters or numbers.', true);
});

ui.showScreen('start');
// An invite link carries the lobby in the form Playroom uses: #r=R<code>.
const invited = /[#&]r=R(\w+)/.exec(location.hash)?.[1];
if (invited) enterLobby(invited.toUpperCase());

// ---- Every frame ----

const timer = new THREE.Timer();
timer.connect(document); // pauses the timer while the tab is hidden

renderer.setAnimationLoop((time) => {
  timer.update(time);
  const dt = Math.min(timer.getDelta(), 0.1); // never simulate more than 100 ms in one step

  if (session) {
    const { player, multiplayer, game } = session;
    const canMove = game.playersCanMove;
    joystick.setVisible(canMove);
    player.step(canMove ? input.move : 0, canMove ? input.turn : 0, dt);
    multiplayer.update(dt);

    updateFollowCamera(camera, player, dt);
    camera.updateMatrixWorld();
    game.update(dt); // takes over the camera for the distances view
    setInset(game.cameraInset);
  } else {
    // Start screen: the globe turning slowly between the title and the sheet.
    joystick.setVisible(false);
    const angle = time * 0.00012;
    camera.position.set(Math.cos(angle), 0.45, Math.sin(angle)).setLength(config.globeRadius * 3.8);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, config.globeRadius * 0.45, 0); // aim above the globe, so it sits below the title
    setInset(ui.sheetHeight('start'));
  }

  sun.position.copy(camera.position);
  renderer.render(scene, camera);
});
