import { expect, test } from 'bun:test';
import { BufferGeometry, Group, Mesh } from 'three';
import { cycle } from './course';
import { createRefuges } from './refuge';
import { createRefugeGeometry } from './refugeGeometry';
import { shoulderRearLimit, visitVisibleShoulders } from './refugeVisibility';
import { createRun, game, refugePanel } from './runner';

test('shoulder culling keeps both ends across the lap seam', () => {
  const { bounds, geometry } = createRefugeGeometry();
  geometry.dispose();
  const cuts = bounds.flatMap(({ distance, minZ, maxZ }) => [
    distance + shoulderRearLimit - minZ,
    distance - game.viewDistance - maxZ,
  ]);
  const probes = [0, cycle - 0.001, ...cuts.flatMap((cut) => [cut - 0.02, cut + 0.02])];
  for (const probe of probes) {
    const distance = (probe + cycle) % cycle;
    const selected = new Set<number>();
    visitVisibleShoulders(bounds, distance, (first, end) => {
      for (let index = first; index < end; index++) {
        expect(selected.has(index)).toBe(false);
        selected.add(index);
      }
    });
    for (const [index, section] of bounds.entries()) {
      const delta = distance - section.distance;
      const z = delta - Math.floor(delta / cycle + 0.5) * cycle;
      const intersects =
        z + section.minZ <= shoulderRearLimit && z + section.maxZ >= -game.viewDistance;
      expect(selected.has(index)).toBe(intersects);
    }
  }
});

test('the trailing panel stays visible after its center passes the camera', () => {
  const sections = [{ distance: 100, minZ: -15, maxZ: 14 }];
  const visible = (distance: number) => {
    const panels: number[] = [];
    visitVisibleShoulders(sections, distance, (first) => panels.push(first));
    return panels;
  };
  expect(visible(100 + shoulderRearLimit + 4)).toEqual([0]);
  expect(visible(100 + shoulderRearLimit + 16)).toEqual([]);
});

test('shoulder cracks stay with the fallen panel until it leaves view', () => {
  const scene = new Group();
  const refuges = createRefuges(scene);
  const mesh = scene.children[0];
  if (!(mesh instanceof Mesh)) throw new Error('Missing shoulder mesh');
  const geometry: unknown = mesh.geometry;
  if (!(geometry instanceof BufferGeometry)) throw new Error('Missing shoulder geometry');
  const indices = geometry.getIndex();
  if (!indices) throw new Error('Missing shoulder indices');
  const run = createRun(1);
  refuges.draw(run, -1, 0, 1);
  const deckRanges = geometry.groups.length;
  const cracks = () =>
    geometry.groups.slice(deckRanges).map(({ start, count }) => ({
      panel: geometry.attributes.panel.getY(indices.getX(start)),
      count,
    }));
  const count = game.refugeCracks.length * 12;
  expect(cracks()).toEqual([]);

  run.refugeStreak = 1;
  refuges.draw(run, -1, 0, 1);
  expect(cracks()).toEqual([{ panel: refugePanel(0, -1), count }]);

  run.refugeStreak = 0;
  run.fellAt = 0;
  run.fellGate = 0;
  run.fellLane = 3;
  refuges.draw(run, 1, 0, 1);
  expect(cracks()).toEqual([{ panel: refugePanel(0, 3), count }]);

  run.elapsed = game.fallDuration;
  refuges.draw(run, 1, 0, 1);
  expect(cracks()).toEqual([{ panel: refugePanel(0, 3), count }]);

  run.elapsed += shoulderRearLimit / game.speed;
  refuges.draw(run, 1, 0, 1);
  expect(cracks()).toEqual([]);
});
