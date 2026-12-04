import game from '../../unity/Assets/FroCache/Resources/Runner.json';
import { cycle, inSpace, spaceEnd, spaceStart, travel } from './course';

const step = 1.6;
export const laneHalfWidth = 0.5;
export const shoulderInnerOffset = 1 + laneHalfWidth - game.refugeOffset;
export const courseSamples = [
  ...new Set([
    ...Array.from({ length: Math.ceil(cycle / step) }, (_, index) => index * step),
    spaceStart,
    spaceEnd,
    cycle,
  ]),
].sort((a, b) => a - b);

const adjoiningSamples = [
  ...courseSamples.slice(0, -1).map((distance) => distance - cycle),
  ...courseSamples,
  ...courseSamples.slice(1).map((distance) => distance + cycle),
];

function nearestIndex(distance: number) {
  let index = 1;
  while (
    index < adjoiningSamples.length - 1 &&
    (adjoiningSamples[index] + adjoiningSamples[index + 1]) / 2 < distance
  )
    index++;
  return index;
}

export const shoulderSections = game.rows.flatMap(({ at }, index, rows) => {
  if (inSpace(at)) return [];
  const before = rows[index - 1]?.at ?? rows[rows.length - 1].at - game.duration;
  const after = rows[index + 1]?.at ?? rows[0].at + game.duration;
  const start = inSpace(before) ? spaceEnd : travel((at + before) / 2);
  const end = inSpace(after) ? spaceStart : travel((at + after) / 2);
  return [
    {
      gate: index,
      distance: travel(at),
      samples: adjoiningSamples.slice(nearestIndex(start), nearestIndex(end) + 1),
    },
  ];
});
