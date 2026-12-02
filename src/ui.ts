import { faceUrl } from './avatar';
import { config } from './config';
import type { Profile } from './multiplayer';

// Fills in the screens declared in index.html. The game calls these every
// frame with what should be showing; nothing here knows the rules.

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// Only touch the page when something changed, so per-frame calls stay cheap.
const written = new WeakMap<Element, string>();
function setHtml(el: Element, html: string) {
  if (written.get(el) === html) return;
  written.set(el, html);
  el.innerHTML = html;
}
const setText = (el: Element, text: string) => setHtml(el, escapeHtml(text));

// Names come from other players' browsers, so never put them in HTML unescaped.
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// "12 700 m": whole hundreds of metres, thousands set apart by a space.
export function formatMetres(metres: number): string {
  return `${(Math.round(metres / 100) * 100).toLocaleString('en').replace(/,/g, ' ')} m`;
}

export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

// A player's face in a ring of their colour.
export function faceHtml(profile: Profile): string {
  const color = `#${profile.color.toString(16).padStart(6, '0')}`;
  return `<span class="face" style="--c:${color};background-image:url(${faceUrl(profile.face)})"></span>`;
}

export const check = (size: number) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"></path></svg>`;
const TROPHY =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3"></path></svg>';

export type Screen = 'start' | 'lobby' | 'countdown' | 'running' | 'stop' | 'reveal' | 'leaderboard';
const screens = [...document.querySelectorAll<HTMLElement>('.screen')];

export function showScreen(name: Screen) {
  for (const screen of screens) screen.hidden = screen.id !== name;
}

// Height of the white sheet at the bottom of a screen, in CSS pixels.
export const sheetHeight = (screen: Screen) => $(screen).querySelector<HTMLElement>('.sheet')!.offsetHeight;

function setRound(round: number) {
  const text = `Round ${round} of ${config.game.rounds}`;
  for (const el of document.querySelectorAll('.round-pill, .round-text')) setText(el, text);
}

// A countdown ring: `seconds` in the middle, `fraction` (0..1) of the circle left.
const RING_LENGTH = 2 * Math.PI * 27;
function setRing(ring: Element, seconds: number, fraction: number) {
  if (!ring.firstChild) {
    ring.innerHTML =
      '<svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><circle class="track" cx="32" cy="32" r="27"></circle>' +
      `<circle class="left" cx="32" cy="32" r="27" stroke-dasharray="${RING_LENGTH}"></circle></svg><span></span>`;
  }
  ring.querySelector<SVGElement>('.left')!.style.strokeDashoffset = String(RING_LENGTH * (1 - fraction));
  setText(ring.querySelector('span')!, String(seconds));
}

// ---- Start ----

export function showStartMessage(message: string, isError = false) {
  setText($('join-hint'), message);
  $('join-hint').classList.toggle('error', isError);
}

// ---- Lobby ----

export interface LobbyRunner {
  profile: Profile;
  name: string;
  isMe: boolean;
  ready: boolean;
}

export function renderLobby(v: { code: string; title: string; text: string; runners: LobbyRunner[]; ready: boolean }) {
  setText($('lobby-code'), v.code);
  setText($('lobby-title'), v.title);
  setHtml($('lobby-text'), v.text);
  setText($('ready-count'), `${v.runners.filter((r) => r.ready).length} of ${v.runners.length} ready`);
  setHtml(
    $('runners'),
    v.runners
      .map(
        (r) =>
          `<div class="runner${r.ready ? ' ready' : ''}${r.isMe ? ' is-me' : ''}">${faceHtml(r.profile)}` +
          `<span${r.isMe ? ' class="me"' : ''}>${escapeHtml(r.name)}</span><small>${r.ready ? 'Ready' : 'Not ready'}</small></div>`,
      )
      .join(''),
  );
  const button = $('ready');
  button.className = v.ready ? 'btn pressed' : 'btn primary';
  button.setAttribute('aria-pressed', String(v.ready));
  setHtml(button, v.ready ? `${check(20)} Ready · tap to undo` : "I'm ready");
}

// ---- Countdown ----

export function renderCountdown(v: { round: number; number: number; pill: string; allReady: boolean; caption: string; hint: string }) {
  setRound(v.round);
  const pill = $('countdown-pill');
  pill.classList.toggle('green', v.allReady);
  setHtml(pill, `${v.allReady ? check(16) : TROPHY} ${escapeHtml(v.pill)}`);
  setText($('count-number'), String(v.number));
  const total = config.game.countdownSeconds;
  setHtml(
    $('count-dashes'),
    Array.from({ length: total }, (_, i) => `<span${i <= total - v.number ? ' class="on"' : ''}></span>`).join(''),
  );
  setText($('count-caption'), v.caption);
  setText($('count-hint'), v.hint);
}

// ---- Go to + running ----

export function renderRunning(v: { round: number; place: string; timeLeft: number; big: boolean }) {
  setRound(v.round);
  $('prompt-big').hidden = !v.big;
  $('prompt-small').hidden = v.big;
  for (const el of document.querySelectorAll('#running .place')) {
    setText(el, v.place);
    el.classList.toggle('long', v.place.length > 26);
  }
  const seconds = config.game.roundSeconds;
  setText($('prompt-help'), `You have ${seconds} seconds. Be as close as you can when the clock hits zero.`);
  for (const ring of document.querySelectorAll('#running .ring')) setRing(ring, v.timeLeft, v.timeLeft / seconds);
}

// ---- Stop ----

export function renderStop(round: number) {
  setRound(round);
  setRing(document.querySelector('#stop .ring')!, 0, 0);
}

// ---- Distances and leaderboard ----

export interface Row {
  profile: Profile;
  name: string;
  isMe: boolean;
  value: string;
  note?: string; // small line under the name
}

function rowsHtml(rows: Row[]): string {
  return rows
    .map(
      (r, i) =>
        `<div class="row${i === 0 ? ' first' : ''}"><span class="rank">${i + 1}</span>${faceHtml(r.profile)}` +
        `<span class="name${r.isMe ? ' me' : ''}">${escapeHtml(r.name)}${r.note ? `<small>${escapeHtml(r.note)}</small>` : ''}</span>` +
        `<span class="value">${r.value}</span></div>`,
    )
    .join('');
}

export function renderReveal(v: { round: number; headline: string; next: string; rows: Row[] }) {
  setRound(v.round);
  setText($('closest-pill'), v.headline);
  setText($('next-chip'), v.next);
  setHtml($('round-rows'), rowsHtml(v.rows));
}

// The map scale under the distances view: a bar of a round number of metres, about 70 px wide.
export function renderScale(metresPerPixel: number) {
  const most = metresPerPixel * 70;
  const power = 10 ** Math.floor(Math.log10(most));
  const metres = [5, 2, 1].find((step) => step * power <= most)! * power;
  setText($('scale-label'), formatMetres(metres));
  $('scale-bar').style.width = `${(metres / metresPerPixel).toFixed(0)}px`;
}

export function renderLeaderboard(v: { pill: string; title: string; winner: Profile; text: string; rows: Row[] }) {
  setText($('final-pill'), v.pill);
  setText($('final-title'), v.title);
  setHtml($('winner-face'), `${faceHtml(v.winner)}<span class="badge">1st</span>`);
  setText($('winner-text'), v.text);
  setHtml($('final-rows'), rowsHtml(v.rows));
}
