import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

/** Everything that changes per frame. Shaders read only these, so a frame number decides the picture. */
export const u = {
  time: uniform(0),
  /** Wind on the ground plane, three.js x/z, unit length. */
  wind: uniform(new THREE.Vector2(1, 0)),
  windSpeed: uniform(10),
  /** The same wind as it crosses the screen, for the sky. */
  windScreen: uniform(new THREE.Vector2(1, 0)),
  /** Lightning, 0..1. */
  flash: uniform(0),
  /** The ground sketch appearing from the middle out, 0..1. */
  reveal: uniform(1),
};
