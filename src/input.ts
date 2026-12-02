// Keyboard state. `move` and `turn` are each -1, 0 or 1.

const down = new Set<string>();

window.addEventListener('keydown', (e) => down.add(e.code));
window.addEventListener('keyup', (e) => down.delete(e.code));
window.addEventListener('blur', () => down.clear());

const axis = (positive: string[], negative: string[]) =>
  Number(positive.some((k) => down.has(k))) - Number(negative.some((k) => down.has(k)));

export const input = {
  get move() {
    return axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']);
  },
  get turn() {
    return axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']); // +1 = turn right
  },
};
