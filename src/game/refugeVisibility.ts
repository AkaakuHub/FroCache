import { cycle } from './course';
import { game } from './runner';

export const shoulderRearLimit = 22;

export type ShoulderBounds = { distance: number; minZ: number; maxZ: number };

export function visitVisibleShoulders(
  sections: readonly ShoulderBounds[],
  distance: number,
  visit: (first: number, end: number) => void,
) {
  let first = -1;
  for (let index = 0; index < sections.length; index++) {
    const section = sections[index];
    const shift = distance - section.distance;
    const z = shift - Math.floor(shift / cycle + 0.5) * cycle;
    if (z + section.minZ <= shoulderRearLimit && z + section.maxZ >= -game.viewDistance) {
      if (first < 0) first = index;
    } else if (first >= 0) {
      visit(first, index);
      first = -1;
    }
  }
  if (first >= 0) visit(first, sections.length);
}
