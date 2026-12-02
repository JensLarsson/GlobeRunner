import * as THREE from 'three';
import { config } from './config';
import { greatCircleKm, vector3ToLatLon } from './geo';
import type { Player } from './player';
import prompts from './prompts.json';
import { Reveal } from './reveal';

// The game flow:
//   menu -> lobby (everyone on the map, press Ready) -> countdown (3-2-1)
//   -> running (prompt + timer) -> stop ("STOP!") -> reveal (distances)
//   -> countdown for the next round ... -> leaderboard after the last round.
//
// Everything here is local for now: the lobby code is only displayed, and
// `contestants` holds just this player. Multiplayer will share this state.

type Phase = 'menu' | 'lobby' | 'countdown' | 'running' | 'stop' | 'reveal' | 'leaderboard';

export interface Contestant {
  name: string;
  color: THREE.ColorRepresentation;
  player: Player;
  ready: boolean;
  totalKm: number;
}

const $ = (id: string) => document.getElementById(id)!;
const ui = {
  menu: $('menu'),
  joinCode: $('join-code') as HTMLInputElement,
  ready: $('ready'),
  status: $('status'),
  prompt: $('prompt'),
  timer: $('timer'),
  results: $('results'),
  big: $('big'),
  leaderboard: $('leaderboard'),
  leaderboardRows: $('leaderboard-rows'),
};

function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${Math.round(km).toLocaleString('en')} km`;
}

// "Paris" -> "Go to Paris"; prompts written as questions are shown as they are.
function promptText(prompt: string): string {
  return prompt.endsWith('?') ? prompt : `Go to ${prompt}`;
}

export class Game {
  private phase: Phase = 'menu';
  private timeLeft = 0; // seconds until the current phase ends (timed phases only)
  private lobbyCode = '';
  private round = 0;
  private roundPrompts: typeof prompts = [];
  private reveal?: Reveal;

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private contestants: Contestant[],
    private me: Contestant,
  ) {
    $('start-lobby').addEventListener('click', () => {
      const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
      this.enterLobby(Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join(''));
    });
    $('join-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = ui.joinCode.value.trim().toUpperCase();
      if (code) this.enterLobby(code);
    });
    ui.ready.addEventListener('click', () => {
      this.me.ready = !this.me.ready;
      ui.ready.blur(); // so the keyboard keeps driving the player, not the button
      this.showLobby();
    });
    $('play-again').addEventListener('click', () => this.enterLobby(this.lobbyCode));
  }

  // Players can run around in the lobby and during a round, not in between.
  get playersCanMove(): boolean {
    return this.phase === 'lobby' || this.phase === 'running';
  }

  // Call every frame. Returns true while the results view is driving the camera.
  update(dt: number): boolean {
    if (this.phase === 'lobby' && this.contestants.every((c) => c.ready)) this.startGame();

    this.timeLeft -= dt;
    if (this.phase === 'countdown') {
      ui.big.textContent = String(Math.ceil(this.timeLeft));
      if (this.timeLeft <= 0) this.startRound();
    } else if (this.phase === 'running') {
      ui.timer.textContent = String(Math.ceil(this.timeLeft));
      if (this.timeLeft <= 0) this.stopRound();
    } else if (this.phase === 'stop') {
      if (this.timeLeft <= 0) this.showReveal();
    } else if (this.phase === 'reveal') {
      this.reveal!.updateCamera(this.camera, dt);
      if (this.timeLeft <= 0) {
        this.clearReveal();
        if (this.round < config.game.rounds) this.startCountdown();
        else this.showLeaderboard();
      }
    }
    return this.phase === 'reveal';
  }

  private enterLobby(code: string) {
    this.phase = 'lobby';
    this.lobbyCode = code;
    for (const c of this.contestants) {
      c.ready = false;
      c.totalKm = 0;
    }
    ui.menu.hidden = true;
    ui.leaderboard.hidden = true;
    ui.ready.hidden = false;
    this.showLobby();
  }

  private showLobby() {
    ui.status.textContent = `Lobby ${this.lobbyCode}`;
    ui.prompt.textContent = this.me.ready ? 'Waiting for everyone to be ready…' : 'Press Ready when you are set';
    ui.ready.textContent = this.me.ready ? 'Ready ✓' : 'Ready';
    ui.ready.classList.toggle('on', this.me.ready);
  }

  private startGame() {
    this.round = 0;
    this.roundPrompts = [...prompts].sort(() => Math.random() - 0.5).slice(0, config.game.rounds);
    ui.ready.hidden = true;
    this.startCountdown();
  }

  private startCountdown() {
    this.phase = 'countdown';
    this.timeLeft = config.game.countdownSeconds;
    ui.status.textContent = `Lobby ${this.lobbyCode} · Round ${this.round + 1} of ${config.game.rounds}`;
    ui.prompt.textContent = '';
    ui.results.textContent = '';
  }

  private startRound() {
    this.phase = 'running';
    this.timeLeft = config.game.roundSeconds;
    this.round++;
    ui.big.textContent = '';
    ui.prompt.textContent = promptText(this.roundPrompts[this.round - 1].prompt);
  }

  private stopRound() {
    this.phase = 'stop';
    this.timeLeft = config.game.stopSeconds;
    ui.timer.textContent = '';
    ui.big.textContent = 'STOP!';
  }

  private showReveal() {
    this.phase = 'reveal';
    this.timeLeft = config.game.revealSeconds;
    ui.big.textContent = '';

    const target = this.roundPrompts[this.round - 1];
    const scored = this.contestants
      .map((c) => ({ c, km: greatCircleKm(vector3ToLatLon(c.player.position), target) }))
      .sort((a, b) => a.km - b.km);
    for (const { c, km } of scored) c.totalKm += km;

    ui.results.textContent = scored.map(({ c, km }) => `${c.name}: ${formatDistance(km)} away`).join('\n');
    this.reveal = new Reveal(
      target,
      scored.map(({ c, km }) => ({
        position: c.player.position,
        text: `${c.name}: ${formatDistance(km)}`,
        color: c.color,
      })),
      this.camera,
    );
    this.scene.add(this.reveal.group);
  }

  private clearReveal() {
    this.scene.remove(this.reveal!.group);
    this.reveal!.dispose();
    this.reveal = undefined;
  }

  private showLeaderboard() {
    this.phase = 'leaderboard';
    ui.prompt.textContent = '';
    ui.results.textContent = '';
    ui.status.textContent = `Lobby ${this.lobbyCode}`;
    const ranked = [...this.contestants].sort((a, b) => a.totalKm - b.totalKm);
    ui.leaderboardRows.replaceChildren(
      ...ranked.map((c, i) => {
        const row = document.createElement('tr');
        for (const text of [`${i + 1}.`, c.name, `${formatDistance(c.totalKm)} off in total`]) {
          row.insertCell().textContent = text;
        }
        return row;
      }),
    );
    ui.leaderboard.hidden = false;
  }
}
