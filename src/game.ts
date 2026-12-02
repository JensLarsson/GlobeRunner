import * as THREE from 'three';
import { getRoomCode, getState, isHost, myPlayer, setState } from 'playroomkit';
import { config } from './config';
import { greatCircleKm, vector3ToLatLon } from './geo';
import { Marker } from './markers';
import { drawMinimap } from './minimap';
import type { Multiplayer, Runner } from './multiplayer';
import prompts from './prompts.json';
import { Reveal } from './reveal';
import * as ui from './ui';

// The game flow, the same for everyone in the lobby:
//
//   lobby (run around, press ready) -> countdown (3-2-1) -> running (prompt
//   and timer) -> stop ("STOP!") -> reveal (distances) -> countdown for the
//   next round ... -> leaderboard after the last round -> lobby again.
//
// One browser, the host, decides when each step happens and writes it to the
// room's shared state. Every browser, the host's included, draws whatever
// that state says. If the host leaves, Playroom makes someone else the host
// and they carry on from the shared state.

type Phase = 'lobby' | 'countdown' | 'running' | 'stop' | 'reveal' | 'leaderboard';

interface Result {
  id: string; // player id
  lat: number; // where they were at STOP
  lon: number;
  metres: number; // from the target
}

interface RoomState {
  gameNumber: number; // goes up each time the lobby starts over
  phase: Phase;
  round: number; // 1 for the first round
  timeLeft: number; // whole seconds left in this phase
  order: number[]; // the prompt for each round, as indices into prompts.json
  results: Result[]; // the round just played, closest first
  totals: Record<string, number>; // metres off so far, by player id
  wins: Record<string, number>; // rounds each player was closest in
}

// Playroom state keys. ROOM is shared and written by the host only; the rest
// are per player, each written by that player.
const ROOM = 'game';
const READY = 'ready'; // the gameNumber the player is ready to start
const FINISH = 'finish'; // { game, round, lat, lon }: where the player was at STOP
const AGAIN = 'again'; // the gameNumber whose leaderboard the player wants to leave

// What a round costs a player who was not there for it: half-way round the world.
const MISSED_ROUND = 20_015_000;

const newLobby = (gameNumber: number): RoomState => ({
  gameNumber,
  phase: 'lobby',
  round: 0,
  timeLeft: 0,
  order: [],
  results: [],
  totals: {},
  wins: {},
});

const isReady = (runner: Runner, room: RoomState) => runner.state.getState(READY) === room.gameNumber;
const nameOf = (runner: Runner) => (runner.isMe ? 'You' : runner.profile.name);
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const head = new THREE.Vector3();

export class Game {
  private phase: Phase = 'lobby';

  // Host only.
  private wasHost = false;
  private clock = 0; // seconds left in the current phase
  private lastTick = performance.now();

  private reported = ''; // the round this browser has sent its finish for
  private reveal?: Reveal;
  private revealInset = 0;
  private tags = new Map<string, Marker>(); // name tags, by player id
  private notice = ''; // a short message shown in the lobby
  private noticeUntil = 0;

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private multiplayer: Multiplayer,
    private map: HTMLCanvasElement, // the flat Earth map, for the mini-map
  ) {
    ui.$('ready').addEventListener('click', () => {
      const room = this.room();
      const me = this.multiplayer.runners()[0];
      me.state.setState(READY, isReady(me, room) ? 0 : room.gameNumber, true);
      ui.$('ready').blur(); // so the keyboard keeps driving the player, not the button
    });
    ui.$('play-again').addEventListener('click', () => myPlayer().setState(AGAIN, this.room().gameNumber, true));
    ui.$('share').addEventListener('click', () => this.share());
    for (const id of ['leave', 'leave-lobby']) ui.$(id).addEventListener('click', leave);

    // The host's clock runs on a timer rather than once per frame, because
    // browsers stop drawing frames in a tab that is in the background.
    setInterval(() => this.hostTick(), 200);
  }

  // Players can run around in the lobby and during a round, not in between.
  get playersCanMove(): boolean {
    return this.phase === 'lobby' || this.phase === 'running';
  }

  // How many pixels at the bottom of the screen the camera should treat as
  // not there, because a sheet covers them.
  get cameraInset(): number {
    if (this.reveal) return this.reveal.progress * this.revealInset;
    if (this.phase !== 'lobby') return 0;
    // In the lobby, just enough that the sheet doesn't hide the player, whose
    // feet are about 70% of the way down the camera's view.
    const clear = window.innerHeight - ui.sheetHeight('lobby') - 16;
    return Math.max(0, Math.round(window.innerHeight - clear / 0.7));
  }

  private room(): RoomState {
    return (getState(ROOM) as RoomState | undefined) ?? newLobby(1);
  }

  // ---- The host: moves the game from step to step ----

  private hostTick() {
    const now = performance.now();
    const dt = (now - this.lastTick) / 1000;
    this.lastTick = now;
    if (!isHost()) {
      this.wasHost = false;
      return;
    }

    const room = getState(ROOM) as RoomState | undefined;
    if (!room) return setState(ROOM, newLobby(1), true);
    if (!this.wasHost) this.clock = room.timeLeft; // just became host: carry on from the shared timer
    this.wasHost = true;

    const runners = this.multiplayer.runners();
    const go = (phase: Phase, seconds: number, changes: Partial<RoomState> = {}) => {
      this.clock = seconds;
      setState(ROOM, { ...room, ...changes, phase, timeLeft: Math.ceil(seconds) }, true);
    };
    const { game } = config;

    if (room.phase === 'lobby') {
      if (runners.every((r) => isReady(r, room))) {
        const order = prompts.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, game.rounds);
        go('countdown', game.countdownSeconds, { round: 1, order });
      }
      return;
    }
    if (room.phase === 'leaderboard') {
      if (runners.some((r) => r.state.getState(AGAIN) === room.gameNumber)) setState(ROOM, newLobby(room.gameNumber + 1), true);
      return;
    }

    // The timed phases.
    this.clock -= dt;
    if (this.clock > 0) {
      const timeLeft = Math.ceil(this.clock);
      if (timeLeft !== room.timeLeft) setState(ROOM, { ...room, timeLeft }, true);
    } else if (room.phase === 'countdown') {
      go('running', game.roundSeconds);
    } else if (room.phase === 'running') {
      go('stop', game.stopSeconds);
    } else if (room.phase === 'stop') {
      go('reveal', game.revealSeconds, this.score(room, runners));
    } else if (room.round < game.rounds) {
      go('countdown', game.countdownSeconds, { round: room.round + 1 });
    } else {
      go('leaderboard', 0);
    }
  }

  // Works out everyone's distance for the round that just stopped.
  private score(room: RoomState, runners: Runner[]): Partial<RoomState> {
    const target = prompts[room.order[room.round - 1]];
    const results = runners
      .map((runner): Result => {
        // Use the spot the player reported; if it never arrived, where we last saw them.
        const finish = runner.state.getState(FINISH);
        const reported =
          finish?.game === room.gameNumber &&
          finish.round === room.round &&
          Number.isFinite(finish.lat) &&
          Number.isFinite(finish.lon);
        const { lat, lon } = reported ? finish : vector3ToLatLon(runner.player.position);
        return { id: runner.id, lat, lon, metres: Math.round(greatCircleKm({ lat, lon }, target) * 1000) };
      })
      .sort((a, b) => a.metres - b.metres);

    const totals = { ...room.totals };
    const wins = { ...room.wins };
    for (const { id, metres } of results) {
      totals[id] = (totals[id] ?? (room.round - 1) * MISSED_ROUND) + metres; // late joiners pay for missed rounds
    }
    if (results.length > 0) wins[results[0].id] = (wins[results[0].id] ?? 0) + 1;
    return { results, totals, wins };
  }

  // ---- Everyone: draws the current step ----

  // Call every frame, after the follow camera has been placed. During the
  // distances view this moves the camera itself.
  update(dt: number) {
    const runners = this.multiplayer.runners();
    const me = runners[0];
    const room = this.room();
    this.phase = room.phase;

    // Tell the host where I was when STOP came, once per round.
    const roundKey = `${room.gameNumber}:${room.round}`;
    if (room.phase === 'stop' && this.reported !== roundKey) {
      this.reported = roundKey;
      const { lat, lon } = vector3ToLatLon(me.player.position);
      me.state.setState(FINISH, { game: room.gameNumber, round: room.round, lat, lon }, true);
    }

    if (room.phase !== 'reveal' && this.reveal) {
      this.reveal.dispose();
      this.reveal = undefined;
    }

    ui.showScreen(room.phase);
    if (room.phase === 'lobby') this.showLobby(room, runners);
    else if (room.phase === 'countdown') this.showCountdown(room, runners);
    else if (room.phase === 'running') this.showRunning(room, me);
    else if (room.phase === 'stop') ui.renderStop(room.round);
    else if (room.phase === 'reveal') this.showReveal(room, runners, dt);
    else this.showLeaderboard(room, runners);

    this.placeTags(room, runners);
  }

  private showLobby(room: RoomState, runners: Runner[]) {
    const ready = isReady(runners[0], room);
    const waiting = runners.filter((r) => !isReady(r, room)).map(nameOf);
    const alone = runners.length === 1;

    let title = alone ? "You've landed" : "Everyone's landed";
    let text = alone
      ? 'Share the code to bring other runners in. The game starts when everyone is ready.'
      : 'Have a run around. The game starts when all runners are ready.';
    if (ready) {
      title = waiting.length === 0 ? 'Here we go…' : `Waiting for ${waiting.length > 2 ? `${waiting.length} runners` : waiting.join(' and ')}`;
      text = 'The countdown starts the moment the last runner is ready.';
    } else {
      text += '<span class="keys-help"> Use W A S D or the arrow keys.</span>';
    }
    if (performance.now() < this.noticeUntil) text = this.notice;

    ui.renderLobby({
      code: getRoomCode() ?? '',
      title,
      text,
      ready,
      runners: runners.map((r) => ({ profile: r.profile, name: nameOf(r), isMe: r.isMe, ready: isReady(r, room) })),
    });
  }

  private showCountdown(room: RoomState, runners: Runner[]) {
    const first = room.round === 1;
    let pill = runners.length > 1 ? `All ${runners.length} ready` : 'Ready';
    if (!first) {
      const standings = this.standings(room, runners);
      const place = standings.findIndex((r) => r.isMe) + 1;
      pill = place > 0 ? `You're ${ui.ordinal(place)} · ${ui.formatMetres(room.totals[runners[0].id])}` : 'Joining in';
    }
    ui.renderCountdown({
      round: room.round,
      number: Math.max(1, room.timeLeft),
      pill,
      allReady: first,
      caption: first ? 'Get set…' : `Round ${room.round} starts in…`,
      hint: first ? 'Your clue appears on GO' : 'You start from where you stopped',
    });
  }

  private showRunning(room: RoomState, me: Runner) {
    const big = room.timeLeft > config.game.roundSeconds - config.game.promptSeconds;
    ui.renderRunning({ round: room.round, place: prompts[room.order[room.round - 1]].prompt, timeLeft: room.timeLeft, big });
    if (!big) drawMinimap(this.map, vector3ToLatLon(me.player.position));
  }

  private showReveal(room: RoomState, runners: Runner[], dt: number) {
    const byId = new Map(runners.map((r) => [r.id, r]));
    const placed = room.results.filter((result) => byId.has(result.id)).map((result) => ({ result, runner: byId.get(result.id)! }));
    const closest = placed[0]?.runner;
    const lastRound = room.round >= config.game.rounds;

    ui.renderReveal({
      round: room.round,
      headline: !closest ? '' : closest.isMe ? 'You were closest!' : `${closest.profile.name} was closest`,
      next: `${lastRound ? 'Leaderboard' : `Round ${room.round + 1}`} in ${room.timeLeft}`,
      rows: placed.map(({ result, runner }) => this.row(runner, ui.formatMetres(result.metres))),
    });

    if (!this.reveal) {
      const target = prompts[room.order[room.round - 1]];
      this.revealInset = ui.sheetHeight('reveal');
      this.reveal = new Reveal(
        this.scene,
        this.camera,
        target,
        ui.escapeHtml(capitalise(target.name ?? target.prompt)),
        placed.map(({ result, runner }) => ({
          lat: result.lat,
          lon: result.lon,
          isMe: runner.isMe,
          html: `${ui.faceHtml(runner.profile)}<span>${ui.formatMetres(result.metres)}</span>`,
        })),
        window.innerWidth / (window.innerHeight - this.revealInset),
      );
    }
    this.reveal.update(this.camera, dt);
    ui.renderScale(this.reveal.metresPerPixel(this.camera, window.innerHeight - this.cameraInset));
  }

  private showLeaderboard(room: RoomState, runners: Runner[]) {
    const standings = this.standings(room, runners);
    const winner = standings[0];
    if (!winner) return;
    const rounds = config.game.rounds;
    const total = ui.formatMetres(room.totals[winner.id]);
    ui.renderLeaderboard({
      pill: `${rounds} rounds done · Lobby ${getRoomCode() ?? ''}`,
      title: winner.isMe ? 'You win!' : `${winner.profile.name} wins!`,
      winner: winner.profile,
      text: `${winner.isMe ? 'Only ' : ''}${total} off across ${rounds} rounds`,
      rows: standings.map((runner) => {
        const wins = room.wins[runner.id] ?? 0;
        return this.row(runner, ui.formatMetres(room.totals[runner.id]), `Closest in ${wins} ${wins === 1 ? 'round' : 'rounds'}`);
      }),
    });
  }

  // The runners who have a score, best (fewest metres off) first.
  private standings(room: RoomState, runners: Runner[]): Runner[] {
    return runners.filter((r) => room.totals[r.id] !== undefined).sort((a, b) => room.totals[a.id] - room.totals[b.id]);
  }

  private row(runner: Runner, value: string, note?: string): ui.Row {
    return { profile: runner.profile, name: nameOf(runner), isMe: runner.isMe, value, note };
  }

  // Name tags over the runners' heads: everyone in the lobby (green with a
  // tick once ready), only the others while a round is on.
  private placeTags(room: RoomState, runners: Runner[]) {
    const inLobby = room.phase === 'lobby';
    const shown = new Set<string>();
    if (inLobby || room.phase === 'countdown' || room.phase === 'running') {
      for (const runner of runners) {
        if (!runner.visible || (runner.isMe && !inLobby)) continue;
        shown.add(runner.id);
        let tag = this.tags.get(runner.id);
        if (!tag) this.tags.set(runner.id, (tag = new Marker('tag')));
        const ready = inLobby && isReady(runner, room);
        tag.setClass('ready', ready);
        tag.setHtml(`<span>${ready ? ui.check(12) : ''}${ui.escapeHtml(nameOf(runner))}</span>`);
        head.copy(runner.player.position).addScaledVector(runner.player.up, config.playerHeight + 0.3);
        tag.place(head, this.camera);
      }
    }
    for (const [id, tag] of this.tags) {
      if (shown.has(id)) continue;
      tag.remove();
      this.tags.delete(id);
    }
  }

  // Shares an invite link: opening it joins this lobby directly.
  private async share() {
    const code = getRoomCode() ?? '';
    const url = `${location.origin}${location.pathname}#r=R${code}`; // the form Playroom itself uses
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Globe Run', text: `Join my Globe Run lobby: ${code}`, url });
      } else {
        await navigator.clipboard.writeText(url);
        this.notice = 'Invite link copied. Send it to your runners.';
        this.noticeUntil = performance.now() + 3000;
      }
    } catch {
      // The player closed the share dialog; nothing to do.
    }
  }
}

// Leaves the lobby and goes back to the start screen. Playroom can only join
// one room per page load, so this reloads the page; closing the connection
// that way is also what tells the others that this player has gone.
function leave() {
  history.replaceState(null, '', location.pathname + location.search); // drop Playroom's #r= so we don't rejoin
  location.reload();
}
