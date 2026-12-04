import type { Matrix4 } from 'three';

export function scrollShadow(output: Matrix4, sampled: Matrix4, distance: number) {
  output.copy(sampled);
  for (let row = 0; row < 4; row++) {
    output.elements[12 + row] -= sampled.elements[8 + row] * distance;
  }
}
