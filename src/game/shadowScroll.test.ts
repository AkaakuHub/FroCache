import { expect, test } from 'bun:test';
import { Matrix4, Vector3 } from 'three';
import { scrollShadow } from './shadowScroll';

test('reusing a shadow map keeps a scrolling gate in the same texels', () => {
  const sampled = new Matrix4().makeRotationX(0.6).setPosition(0.2, 0.3, 0.4);
  const gate = new Vector3(2, 1, -24);
  const expected = gate.clone().applyMatrix4(sampled);
  const shifted = new Matrix4();
  for (const distance of [0.25, 0.75, 2.1]) {
    scrollShadow(shifted, sampled, distance);
    const actual = gate
      .clone()
      .add(new Vector3(0, 0, distance))
      .applyMatrix4(shifted);
    expect(actual.distanceTo(expected)).toBeLessThan(1e-9);
  }
});
