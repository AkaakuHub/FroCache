import { expect, test } from 'bun:test';
import { flightLane, inSpace, star } from './course';
import { FlightControls } from './flightControls';
import { createRun, game } from './runner';

test('flight responds to how long the direction is held at different frame rates', () => {
  function travel(frames: number, duration: number) {
    const run = createRun(11);
    const controls = new FlightControls();
    for (let frame = 0; frame < frames; frame++) controls.advance(run, 1, 0, duration / frames, 1);
    return run.flightX;
  }

  expect(travel(15, 0.5)).toBeCloseTo(travel(60, 0.5), 8);
  expect(travel(60, 0.5)).toBeGreaterThan(travel(6, 0.05) + 2);
});

test('the same proportion of a drag travels the same distance across viewports', () => {
  function drag(width: number, height: number) {
    const run = createRun(11);
    const controls = new FlightControls();
    controls.drag(width / 8, -height / 8, width, height);
    for (let frame = 0; frame < 30; frame++) controls.advance(run, 0, 0, 1 / 60, 1);
    return [run.flightX, run.flightY];
  }

  const [x, y] = drag(1280, 720);
  expect(drag(390, 844)).toEqual([x, y]);
  expect(x).toBeCloseTo(2.625, 4);
  expect(y).toBeCloseTo(1.875, 4);
});

test('adjacent ring rows remain reachable after a reaction delay at boosted pace', () => {
  const rings = game.rows.flatMap((row, index) => (inSpace(row.at) ? [index] : []));
  const step = 1 / 120;
  for (const [group, row] of rings.slice(0, -1).entries()) {
    const next = rings[group + 1];
    const gap = game.rows[next].at - game.rows[row].at;
    for (const pace of [1, 2.2])
      for (const origin of [0, 1, 2])
        for (const lane of [0, 1, 2]) {
          const run = createRun(11);
          const control = new FlightControls();
          const start = star(row, origin);
          const target = star(next, lane);
          run.flightX = start.x;
          run.flightY = start.y;
          for (let time = 0.18; time + step <= gap / pace; time += step) {
            const dx = target.x - run.flightX;
            const dy = target.y - run.flightY;
            control.advance(
              run,
              Math.abs(dx) > 0.3 ? Math.sign(dx) : 0,
              Math.abs(dy) > 0.3 ? Math.sign(dy) : 0,
              step,
              pace,
            );
          }
          expect(flightLane(next, run.flightX, run.flightY, 4)).toBe(lane);
        }
  }
});
