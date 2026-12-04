import { type Matrix4, Vector3 } from 'three';
import { path } from './course';

const across = new Vector3();
const along = new Vector3();
const up = new Vector3();
const back = new Vector3();

export function floorBasis(distance: number, matrix: Matrix4) {
  const left = path(distance, -0.42);
  const right = path(distance, 0.42);
  const behind = path(distance - 0.08, 0);
  const ahead = path(distance + 0.08, 0);
  across.set(right.x - left.x, right.y - left.y, right.z - left.z).normalize();
  along.set(ahead.x - behind.x, ahead.y - behind.y, -0.16);
  up.crossVectors(across, along).normalize();
  back.crossVectors(across, up);
  return matrix.makeBasis(across, up, back);
}
