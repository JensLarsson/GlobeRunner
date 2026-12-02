import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { config } from './config';

// The player character: public/models/avatar/avatar.glb (converted from the
// source FBX by tools/convert-avatar.py). It has two materials: "m_body",
// which takes the player's colour, and "m_head_new", which stays white and
// shows one of the face textures on the front of the head.

export const FACES = [
  'af1-sad', 'af2-happy', 'af3-surprised', 'af4-joy', 'af5-scared', 'af6-angry',
  'af7-confused', 'af8-bored', 'af9-silly', 'af10-sage', 'af11-baby', 'af12-maroon',
];

export const randomFace = () => Math.floor(Math.random() * FACES.length);

let model: THREE.Object3D;
let modelHeight = 1;
const faceTextures = new Map<number, THREE.Texture>();

// Call once before createAvatar.
export async function loadAvatarModel() {
  model = (await new GLTFLoader().loadAsync('models/avatar/avatar.glb')).scene;
  modelHeight = new THREE.Box3().setFromObject(model).max.y;
}

function faceTexture(face: number): THREE.Texture {
  let texture = faceTextures.get(face);
  if (!texture) {
    texture = new THREE.TextureLoader().load(`models/avatar/faces/${FACES[face]}.png`);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false; // glTF models expect unflipped textures
    faceTextures.set(face, texture);
  }
  return texture;
}

// A new avatar, `config.playerHeight` tall, feet at its origin, facing +Z.
// `face` is an index into FACES.
export function createAvatar(color: THREE.ColorRepresentation, face: number): THREE.Object3D {
  const avatar = model.clone();
  avatar.scale.setScalar(config.playerHeight / modelHeight);
  avatar.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const material: THREE.MeshStandardMaterial = node.material.clone();
    if (material.name === 'm_head_new') {
      material.color.set(0xffffff);
      material.map = faceTexture(face);
    } else {
      material.color.set(color);
    }
    node.material = material;
  });
  return avatar;
}
