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

// URL of a face image, relative to the page. `face` is an index into FACES.
export const faceUrl = (face: number) => `models/avatar/faces/${FACES[face]}.png`;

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
    texture = new THREE.TextureLoader().load(faceUrl(face));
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
  // Clones share the model's materials; give this one its own to colour.
  avatar.traverse((node) => {
    if (node instanceof THREE.Mesh) node.material = node.material.clone();
  });
  styleAvatar(avatar, color, face);
  return avatar;
}

// Changes the body colour and face of an avatar made by createAvatar.
export function styleAvatar(avatar: THREE.Object3D, color: THREE.ColorRepresentation, face: number) {
  avatar.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const material: THREE.MeshStandardMaterial = node.material;
    if (material.name === 'm_head_new') {
      material.color.set(0xffffff);
      material.map = faceTexture(face);
    } else {
      material.color.set(color);
    }
  });
}

// Frees what createAvatar made for this avatar. The geometry and the face
// textures are shared with other avatars, so they stay.
export function disposeAvatar(avatar: THREE.Object3D) {
  avatar.traverse((node) => {
    if (node instanceof THREE.Mesh) node.material.dispose();
  });
}
