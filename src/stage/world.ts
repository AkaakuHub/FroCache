import type { Object3D, Scene, WebGLRenderer } from 'three';

export type StageWorld = { renderer: WebGLRenderer; scene: Scene };
export const courseLayer = 0;
export const homeLayer = 1;

export function setAvatarLayer(avatar: Object3D, layer: number) {
  avatar.traverse((part) => part.layers.set(layer));
}
