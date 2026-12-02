import { config } from './config';

// On-screen thumbstick for touch screens. Put a thumb down anywhere on the game
// and drag: the stick jumps under the thumb and the knob follows it. With no
// thumb down it rests in the bottom-left corner as a hint.
//
// `x` and `y` are each -1..1 (x: +1 = right, y: +1 = up, i.e. run forward).

const zone = document.getElementById('joystick')!; // full-screen layer that catches touches
const base = zone.querySelector<HTMLElement>('.base')!;
const knob = zone.querySelector<HTMLElement>('.knob')!;
const { radius, deadZone } = config.joystick;
zone.style.setProperty('--radius', `${radius}px`);

// Show the stick on touch screens, and on any other device once it is touched.
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');

let pointerId: number | null = null; // the touch driving the stick
let centerX = 0;
let centerY = 0;

export const joystick = {
  x: 0,
  y: 0,

  // Hide the stick while the game ignores movement. It keeps following a thumb
  // that is already down, so you can hold it through the countdown.
  setVisible(visible: boolean) {
    if (base.hidden === visible) base.hidden = !visible;
  },
};

zone.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || pointerId !== null) return;
  document.body.classList.add('touch');
  pointerId = e.pointerId;
  zone.setPointerCapture(pointerId); // keep getting moves even over buttons or off-screen
  centerX = e.clientX;
  centerY = e.clientY;
  base.style.left = `${centerX - radius}px`;
  base.style.top = `${centerY - radius}px`;
  base.style.bottom = 'auto';
  zone.classList.add('active');
  moveKnob(e);
});

zone.addEventListener('pointermove', (e) => {
  if (e.pointerId === pointerId) moveKnob(e);
});

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  zone.addEventListener(type, (e) => {
    if (e.pointerId === pointerId) release();
  });
}
window.addEventListener('blur', release);
zone.addEventListener('contextmenu', (e) => e.preventDefault()); // long-press menu on Android

function moveKnob(e: PointerEvent) {
  let dx = (e.clientX - centerX) / radius;
  let dy = (centerY - e.clientY) / radius; // screen y grows downward, ours grows upward
  const length = Math.hypot(dx, dy);
  if (length > 1) {
    dx /= length;
    dy /= length;
  }
  knob.style.transform = `translate(${dx * radius}px, ${-dy * radius}px)`;

  // Stretch the circle onto a square, so a diagonal push gives full speed and
  // full turn together rather than 71% of each.
  const longest = Math.max(Math.abs(dx), Math.abs(dy));
  const stretch = longest > 0 ? Math.min(length, 1) / longest : 0;
  joystick.x = applyDeadZone(dx * stretch);
  joystick.y = applyDeadZone(dy * stretch);
}

// A dead zone per axis: running straight ahead doesn't drift into a slow turn,
// and turning on the spot doesn't creep forward.
function applyDeadZone(v: number): number {
  return (Math.sign(v) * Math.max(0, Math.abs(v) - deadZone)) / (1 - deadZone);
}

function release() {
  pointerId = null;
  joystick.x = 0;
  joystick.y = 0;
  zone.classList.remove('active');
  base.style.left = base.style.top = base.style.bottom = '';
  knob.style.transform = ''; // springs back to the middle (CSS transition)
}
