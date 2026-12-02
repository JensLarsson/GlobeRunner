import * as THREE from 'three';
import { config } from './config';

// A light daytime sky: flat teal overhead, turning almost white just above the
// globe's edge. The same haze also lightens the globe itself near its edge, so
// the horizon reads as soft and far away.
//
// Haze is measured as the angle between a view ray and the globe's edge (as
// seen from the camera), so it looks the same up close and zoomed out.

const SKY = '#a0dee9';
const HAZE = '#f6fcfd';

// GLSL shared by the sky and the globe. Colours are mixed in sRGB, which is
// how the curves below were matched to the mockups.
export const hazeShader = /* glsl */ `
  uniform float globeRadius;
  uniform vec3 hazeColor; // sRGB

  // Degrees between the ray from the camera along dir and the globe's edge:
  // positive above the edge (sky), negative on the globe.
  float degreesFromEdge(vec3 dir) {
    float d = length(cameraPosition);
    float edge = asin(min(globeRadius / d, 1.0));
    float fromCenter = acos(clamp(dot(dir, -cameraPosition / d), -1.0, 1.0));
    return degrees(fromCenter - edge);
  }

  float skyHaze(float deg) {
    deg = max(deg, 0.0);
    return 0.6 * exp(-deg / 2.0) + 0.3 * exp(-deg / 8.0);
  }

  float groundHaze(float deg) {
    return 0.28 * exp(-max(-deg, 0.0) / 3.0);
  }

  vec3 toSRGB(vec3 linear) { return sRGBTransferOETF(vec4(linear, 1.0)).rgb; }
  vec3 toLinear(vec3 srgb) { return sRGBTransferEOTF(vec4(srgb, 1.0)).rgb; }
`;

export function hazeUniforms() {
  return {
    globeRadius: { value: config.globeRadius },
    hazeColor: { value: srgb(HAZE) },
  };
}

// A colour as a plain sRGB vector, for shaders that mix in sRGB.
export function srgb(hex: string): THREE.Vector3 {
  const c = new THREE.Color(hex);
  const out = { r: 0, g: 0, b: 0 };
  c.getRGB(out, THREE.SRGBColorSpace);
  return new THREE.Vector3(out.r, out.g, out.b);
}

export function createSky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...hazeUniforms(), skyColor: { value: srgb(SKY) } },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPosition;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPosition = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 skyColor;
      varying vec3 vWorldPosition;
      ${hazeShader}
      void main() {
        vec3 dir = normalize(vWorldPosition - cameraPosition);
        vec3 color = mix(skyColor, hazeColor, skyHaze(degreesFromEdge(dir)));
        gl_FragColor = vec4(toLinear(color), 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });

  // Big enough to surround every camera position, small enough to stay
  // inside the camera's far plane.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), material);
  sky.renderOrder = -1; // drawn first, behind everything
  sky.frustumCulled = false;
  return sky;
}
