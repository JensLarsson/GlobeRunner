// Keyboard plus the on-screen joystick. `move` and `turn` are each -1..1.

import { joystick } from './joystick';

const down = new Set<string>();

window.addEventListener('keydown', (e) => down.add(e.code));
window.addEventListener('keyup', (e) => down.delete(e.code));
window.addEventListener('blur', () => down.clear());

const axis = (positive: string[], negative: string[]) =>
  Number(positive.some((k) => down.has(k))) - Number(negative.some((k) => down.has(k)));

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

export const input = {
  get move() {
    return clamp(axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) + joystick.y);
  },
  get turn() {
    return clamp(axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) + joystick.x); // +1 = turn right
  },
};
