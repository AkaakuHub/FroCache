import { expect, test } from 'bun:test';
import { cycle, travel } from './course';
import { createGateLayout } from './gateLayout';
import { createRun, game, gateTime } from './runner';

const rows = game.rows.map(({ at }) => ({ distance: travel(at) }));

test('shifting the course alone reuses the visible layout', () => {
  const layout = createGateLayout(rows);
  const run = createRun(1);
  expect(layout.update(run, 0, 0, 1)).toBe(true);
  expect(layout.update(run, 0, 0.01, 1)).toBe(false);
  run.protectedGate = true;
  expect(layout.update(run, 0, 0.02, 1)).toBe(true);
  expect(layout.levels[0]).toBe(-1);
  run.protectedGate = false;
  expect(layout.update(run, 0, 0.03, 1)).toBe(true);
  expect(layout.levels[0]).toBe(0);
});

test('the visible gate keeps its lap when scrolling through the seam', () => {
  const layout = createGateLayout(rows);
  const run = createRun(1);
  layout.update(run, 0, cycle - 0.1, 1);
  expect(layout.levels[0]).toBe(1);
  layout.update(run, 1, 0.1, 1);
  expect(layout.levels[0]).toBe(1);
  expect(layout.update(run, 1, 0.2, 1)).toBe(false);
});

test('collapse advances per frame and updates once more when the old gate disappears', () => {
  const layout = createGateLayout(rows);
  const run = createRun(1);
  run.elapsed = gateTime(0) + 0.1;
  run.next = 1;
  expect(layout.update(run, 0, travel(run.elapsed), 1)).toBe(true);
  expect(layout.fallingRow).toBe(0);
  expect(layout.levels[0]).toBe(0);
  expect(layout.update(run, 0, travel(run.elapsed), 1)).toBe(false);
  run.elapsed += 0.02;
  expect(layout.update(run, 0, travel(run.elapsed), 1)).toBe(true);
  expect(layout.fallProgress).toBeCloseTo(0.12 / 0.34);
  run.elapsed = gateTime(0) + 0.35;
  expect(layout.update(run, 0, travel(run.elapsed), 1)).toBe(true);
  expect(layout.levels[0]).toBe(-1);
  expect(layout.fallingRow).toBe(-1);
});
