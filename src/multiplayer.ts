import * as THREE from 'three';
import { insertCoin, myPlayer, onPlayerJoin, type PlayerState } from 'playroomkit';
import { FACES, createAvatar, disposeAvatar, faceUrl, styleAvatar } from './avatar';
import { config } from './config';
import { createLabel } from './label';
import { Player } from './player';

// Online play through Playroom Kit (https://docs.joinplayroom.com).
//
// Joining: Playroom's own lobby screen comes first. There each player picks a
// name, a colour and a face (the avatar faces are offered as Playroom's
// avatars), and the host presses Launch.
//
// Moving: every client sends its own pose `sendRate` times a second and draws
// everyone else `interpolationDelay` in the past, gliding between the two poses
// it received either side of that moment. The delay hides the gaps between
// updates and the network's jitter, so remote players move smoothly.

export interface Profile {
  name: string;
  color: number; // 0xrrggbb
  face: number; // index into FACES
}

// Player state key for the pose: [time, up.x, up.y, up.z, forward.x, forward.y,
// forward.z], where `time` is the sender's clock in ms and `up` points from the
// globe's centre to the player. Vectors rather than lat/lon/heading, so that
// interpolating behaves the same near the poles as anywhere else.
const POSE = 'pose';

// A change in clock offset bigger than this (ms) means the sender's clock
// started over, as it does when they reload the page.
const RESYNC_MS = 1000;
// How fast the clock offset estimate may grow (ms per ms) when latency rises.
const OFFSET_CREEP = 0.01;

const LABEL_SIZE = 0.035; // fraction of the screen height
const LABEL_HEIGHT = config.playerHeight + 0.6; // above the feet

// Shows Playroom's lobby for room `code` and resolves with this player's
// profile once the game is launched. Call it once per page load.
//
// A `#r=` room in the page URL (Playroom adds one for invite links) takes
// precedence over `code`.
export async function joinRoom(code: string): Promise<Profile> {
  await insertCoin({
    gameId: config.multiplayer.gameId || undefined,
    roomCode: code,
    avatars: FACES.map((_, face) => faceUrl(face)),
  });
  return profileOf(myPlayer());
}

// The name, colour and face picked in Playroom's lobby. Until a remote player's
// profile reaches us it is blank, so the face falls back to one derived from
// the player's id, which every client agrees on.
function profileOf(state: PlayerState): Profile {
  const { name, color, avatarIndex } = state.getProfile();
  const hash = [...state.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0);
  return {
    name: name || 'Player',
    color: color?.hex ?? 0xffffff,
    face: avatarIndex >= 0 ? avatarIndex : hash % FACES.length,
  };
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;

// Keeps this client and the room in step: sends the local player's pose and
// draws everyone else. Create it after joinRoom has resolved.
export class Multiplayer {
  private remotes = new Map<string, RemotePlayer>();
  private sendTimer = 0;

  constructor(
    scene: THREE.Scene,
    private local: Player,
  ) {
    const myId = myPlayer().id;
    // Also called for the players who were already in the room.
    onPlayerJoin((state) => {
      if (state.id === myId || this.remotes.has(state.id)) return;
      const remote = new RemotePlayer(state);
      this.remotes.set(state.id, remote);
      scene.add(remote.player.object);
      state.onQuit(() => {
        scene.remove(remote.player.object);
        remote.dispose();
        this.remotes.delete(state.id);
      });
    });
  }

  // Call every frame, after the local player has moved.
  update(dt: number) {
    const now = performance.now();

    this.sendTimer -= dt;
    if (this.sendTimer <= 0) {
      this.sendTimer = Math.max(0, this.sendTimer + 1 / config.multiplayer.sendRate);
      const { up, forward } = this.local;
      const pose = [Math.round(now), ...[up.x, up.y, up.z, forward.x, forward.y, forward.z].map(round)];
      myPlayer().setState(POSE, pose, false); // unreliable: a lost pose is soon replaced by the next
    }

    for (const remote of this.remotes.values()) remote.update(now, dt);
  }
}

interface Snapshot {
  time: number; // sender's clock, ms
  up: THREE.Vector3;
  forward: THREE.Vector3;
}

const up = new THREE.Vector3();
const forward = new THREE.Vector3();

// Another player in the room, drawn from the poses they send.
class RemotePlayer {
  readonly player: Player;
  private avatar: THREE.Object3D;
  private label?: THREE.Sprite;
  private profileKey = '';

  private snapshots: Snapshot[] = []; // oldest first
  private lastTime = NaN; // `time` of the last pose looked at, accepted or not
  private clockOffset = NaN; // our clock minus theirs (ms), including the quickest recent delivery
  private lastReceived = 0; // our clock when the newest snapshot arrived

  constructor(private state: PlayerState) {
    const { color, face } = profileOf(state);
    this.avatar = createAvatar(color, face);
    this.player = new Player(this.avatar, 0, 0);
    this.player.object.visible = false; // until their first pose arrives
    this.refreshProfile();
  }

  update(now: number, dt: number) {
    this.refreshProfile();
    this.receive(now);
    this.interpolate(now, dt);
  }

  dispose() {
    this.disposeLabel();
    disposeAvatar(this.avatar);
  }

  // The profile can arrive after the player does, so look for changes each frame.
  private refreshProfile() {
    const { name, color, face } = profileOf(this.state);
    const key = `${name}|${color}|${face}`;
    if (key === this.profileKey) return;
    this.profileKey = key;

    styleAvatar(this.avatar, color, face);
    this.disposeLabel();
    this.label = createLabel(name, LABEL_SIZE, `#${new THREE.Color(color).getHexString()}`);
    this.label.material.depthTest = true; // so the globe hides players beyond the horizon
    this.label.position.y = LABEL_HEIGHT;
    this.player.object.add(this.label);
  }

  private disposeLabel() {
    if (!this.label) return;
    this.label.removeFromParent();
    this.label.material.map?.dispose();
    this.label.material.dispose();
  }

  private receive(now: number) {
    const pose: number[] | undefined = this.state.getState(POSE);
    if (!pose || pose[0] === this.lastTime) return;
    const [time, ux, uy, uz, fx, fy, fz] = pose;
    this.lastTime = time;

    const offset = now - time;
    const newest = this.snapshots.at(-1);
    if (!newest || !(Math.abs(offset - this.clockOffset) < RESYNC_MS)) {
      // The first pose, or the sender's clock started over: begin afresh.
      this.snapshots.length = 0;
      this.clockOffset = offset;
    } else if (time <= newest.time) {
      return; // arrived out of order
    } else {
      // Follow the quickest delivery, but let the estimate creep up so that a
      // lasting rise in latency doesn't leave us waiting on poses forever.
      this.clockOffset = Math.min(offset, this.clockOffset + (now - this.lastReceived) * OFFSET_CREEP);
    }
    this.lastReceived = now;
    this.snapshots.push({
      time,
      up: new THREE.Vector3(ux, uy, uz).normalize(),
      forward: new THREE.Vector3(fx, fy, fz),
    });
  }

  private interpolate(now: number, dt: number) {
    const snapshots = this.snapshots;
    if (snapshots.length === 0) return;

    // Keep only the newest pose at or before the moment shown, and those after it.
    const shownTime = now - this.clockOffset - config.multiplayer.interpolationDelay * 1000;
    while (snapshots.length > 1 && snapshots[1].time <= shownTime) snapshots.shift();

    const [a, b] = snapshots;
    let moving = false;
    if (b && shownTime > a.time) {
      const t = (shownTime - a.time) / (b.time - a.time);
      up.lerpVectors(a.up, b.up, t).normalize();
      forward.lerpVectors(a.forward, b.forward, t);
      moving = a.up.distanceToSquared(b.up) > 1e-8;
    } else {
      // Nothing newer has arrived yet: hold the last pose.
      up.copy(a.up);
      forward.copy(a.forward);
    }
    // Lay `forward` flat on the surface (rounding and blending tilt it a little).
    forward.addScaledVector(up, -forward.dot(up));
    if (forward.lengthSq() < 1e-8) forward.copy(a.forward).addScaledVector(up, -a.forward.dot(up));
    forward.normalize();

    this.player.object.visible = true;
    this.player.setPose(up, forward, moving, dt);
  }
}
