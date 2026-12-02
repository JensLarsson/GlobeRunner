import * as THREE from 'three';

// A text label that always faces the camera and keeps the same size on screen
// however far away it is. `size` is roughly a fraction of the screen height.
export function createLabel(text: string, size = 0.045, color = '#ffffff'): THREE.Sprite {
  const fontPx = 48;
  const font = `600 ${fontPx}px system-ui, sans-serif`;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 24;
  canvas.height = fontPx + 20;

  ctx.font = font; // resizing the canvas resets the context
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.strokeText(text, canvas.width / 2, canvas.height / 2);
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, sizeAttenuation: false, depthTest: false }),
  );
  sprite.scale.set((size * canvas.width) / canvas.height, size, 1);
  sprite.renderOrder = 1; // draw on top of the scene
  return sprite;
}
