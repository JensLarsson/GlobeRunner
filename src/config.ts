// All the numbers worth tuning live here. Distances are in world units;
// the player is about 1.5 units tall.

const GLOBE_RADIUS = 25;
const LAP_SECONDS = 30 / 0.9; // time to run once around the globe

export const config = {
  globeRadius: GLOBE_RADIUS,

  // Units per second. Derived from the lap time so it follows the radius;
  // replace with a plain number if you would rather set it directly.
  runSpeed: (2 * Math.PI * GLOBE_RADIUS) / LAP_SECONDS,
  turnSpeed: 2.2, // radians per second

  playerHeight: 1.5,
  hopHeight: 0.2, // the avatar hops while it moves
  hopsPerSecond: 3,

  camera: {
    distance: 7, // how far behind the player
    height: 4.5, // how far above the surface
    lookAhead: 4, // aim this far in front of the player
    fov: 55,
    turnLag: 6, // higher = camera swings behind the player faster
  },

  // The on-screen thumbstick on touch screens, in CSS pixels.
  joystick: {
    radius: 60, // the base is twice this wide; the knob can travel this far from its center
    deadZone: 0.15, // pushes smaller than this fraction of full count as zero
  },

  // Where a new lobby lands: central Sweden, as in the mockups. Players are
  // scattered a few degrees around it so they don't stand inside each other.
  spawn: { lat: 59.3, lon: 15.2 },

  game: {
    rounds: 5, // the start screen's text in index.html mentions rounds and seconds
    countdownSeconds: 3, // the 3-2-1 before each round
    roundSeconds: 20, // time to run to the place
    promptSeconds: 3, // how long the big "Go to" card stays up before it shrinks
    stopSeconds: 2, // how long "STOP!" stays up
    revealSeconds: 8, // how long the distances view stays up
  },

  // Body colours handed out to players as they join (Readyset palette).
  playerColors: [0xf25d82, 0xfca432, 0x00c998, 0xdd77e2, 0x5034c1, 0x198193, 0xf6be61, 0xc64f4f],

  multiplayer: {
    // From https://dev.joinplayroom.com. Playroom works without one, but warns
    // that it may limit daily players.
    gameId: '',
    sendRate: 15, // pose updates per second (Playroom suggests 10-20)
    // Remote players are drawn this many seconds in the past, so the pose after
    // the one they show has usually arrived and there is something to glide
    // toward. Keep it above 1 / sendRate plus the network's jitter.
    interpolationDelay: 0.12,
  },

  // Width of the painted Earth texture in pixels (height is half).
  // Capped by what the GPU supports. 4096 is lighter but blurrier up close.
  textureWidth: 8192,
};
