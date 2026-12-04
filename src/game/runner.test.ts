import { describe, expect, test } from 'bun:test';
import {
  createPath,
  cycle,
  flightLandingLane,
  flightLane,
  inSpace,
  lanePosition,
  path,
  smoothLane,
  spaceEnd,
  spaceStart,
  star,
} from './course';
import {
  courseSamples,
  laneHalfWidth,
  shoulderInnerOffset,
  shoulderSections,
} from './courseSections';
import {
  advanceRun,
  createRun,
  game,
  isFalling,
  postureAt,
  recoveryPose,
  refugePanel,
  refugeWarning,
  runPace,
} from './runner';

describe('光の回廊', () => {
  test('shoulder panels share the road cuts through banks and across the lap seam', () => {
    const sample = createPath(1.7);
    for (const [index, { samples }] of shoulderSections.entries()) {
      expect(samples.length).toBeGreaterThan(1);
      for (const distance of samples) {
        const lap = Math.floor(distance / cycle);
        const shared = courseSamples.find((cut) => Math.abs(cut + lap * cycle - distance) < 1e-8);
        expect(shared).toBeDefined();
        for (const sign of [-1, 1]) {
          const road = sample(distance - lap * cycle, sign * (1 + laneHalfWidth));
          const shoulder = sample(distance, sign * (game.refugeOffset + shoulderInnerOffset));
          expect(
            Math.hypot(road.x - shoulder.x, road.y - shoulder.y, road.z - shoulder.z),
          ).toBeLessThan(1e-8);
        }
      }
      const following = shoulderSections[(index + 1) % shoulderSections.length].samples[0];
      const end = samples[samples.length - 1];
      const next = following + (index === shoulderSections.length - 1 ? cycle : 0);
      expect(next - end).toBeCloseTo(end === spaceStart ? spaceEnd - spaceStart : 0, 8);
    }
  });

  test('consumes the front of the random queue after each correct glyph', () => {
    const run = createRun(11);
    const original = run.queue.slice();
    for (let index = 0; index < 3; index++) {
      const lane = run.gates[index].indexOf(run.queue[0]);
      advanceRun(run, game.rows[index].at - run.elapsed + 0.001, lane);
    }
    expect(run.combo).toBe(3);
    expect(run.cleared).toBe(3);
    expect(run.queue).toHaveLength(4);
    expect(run.queue[0]).toBe(original[3]);
    expect(createRun(12).gates).not.toEqual(run.gates);
  });

  test('a wrong glyph breaks the combo and keeps the requested glyph', () => {
    const run = createRun(7);
    advanceRun(run, game.rows[0].at, run.gates[0].indexOf(run.queue[0]));
    const queue = run.queue.slice();
    advanceRun(
      run,
      game.rows[1].at - run.elapsed,
      run.gates[1].findIndex((symbol) => symbol !== queue[0]),
    );
    expect(run.combo).toBe(0);
    expect(run.cleared).toBe(1);
    expect(run.queue).toEqual(queue);
  });

  test('the course repeats after a full lap and the third mistake ends a run', () => {
    const run = createRun(25);
    const count = game.rows.length;
    for (let cursor = 0; cursor <= count; cursor++) {
      const lap = Math.floor(cursor / count);
      const index = cursor % count;
      const row = game.rows[index];
      const lane = run.gates[index].indexOf(run.queue[0]);
      run.action =
        postureAt(index, lane, lap) === 1 ? 1 : postureAt(index, lane, lap) === 2 ? 2 : 0;
      const gateAt = lap * game.duration + row.at;
      advanceRun(run, gateAt - run.elapsed - 0.01, lane);
      if (inSpace(row.at)) {
        const target = star(index, lane);
        run.flightX = target.x;
        run.flightY = target.y;
      }
      advanceRun(run, 0.011, lane);
    }
    expect(run.next).toBe(count + 1);
    expect(run.lives).toBe(3);
    expect(run.combo).toBe(17);
    for (let index = 1; index <= 3; index++) {
      const lane = run.gates[index].findIndex((glyph) => glyph !== run.queue[0]);
      advanceRun(run, game.duration + game.rows[index].at - run.elapsed + 0.001, lane);
    }
    expect(run.lives).toBe(0);
    const last = run.next;
    advanceRun(run, 100, -1);
    expect(run.next).toBe(last);
  });

  test('two refuge gates collapse the shoulder and the next gate is ignored once', () => {
    const run = createRun(11);
    const target = run.queue[0];
    advanceRun(run, game.rows[0].at, -1);
    expect(run.lives).toBe(3);
    expect(run.refugeStreak).toBe(1);
    expect(refugeWarning(run, -1)).toBe(refugePanel(1, -1));
    expect(refugeWarning(run, 3)).toBe(refugePanel(1, 3));
    expect(refugeWarning(run, 1)).toBe(refugePanel(1, -1));
    advanceRun(run, game.rows[1].at - run.elapsed, -1);
    expect(run.lives).toBe(2);
    expect(refugeWarning(run, -1)).toBe(-1);
    expect(refugePanel(run.fellGate, run.fellLane)).toBe(refugePanel(1, -1));
    expect(run.protectedGate).toBe(true);
    expect(isFalling(run)).toBe(true);
    advanceRun(run, game.fallDuration * 0.2, 1);
    expect(recoveryPose(run).lane).toBe(-1);
    expect(recoveryPose(run).lift).toBeLessThan(0);
    advanceRun(run, game.fallDuration * 0.3, 1);
    expect(recoveryPose(run).lane).toBe(1);
    expect(recoveryPose(run).lift).toBeGreaterThan(0);
    const wrong = (index: number) => run.gates[index].findIndex((glyph) => glyph !== target);
    advanceRun(run, game.rows[2].at - run.elapsed + 0.001, wrong(2));
    expect(run.lives).toBe(2);
    expect(run.protectedGate).toBe(false);
    expect(run.queue[0]).toBe(target);
    advanceRun(run, game.rows[3].at - run.elapsed + 0.001, wrong(3));
    expect(run.lives).toBe(1);
  });

  test('returning to an ordinary lane breaks the refuge streak', () => {
    const run = createRun(11);
    advanceRun(run, game.rows[0].at, 3);
    const correct = run.gates[1].indexOf(run.queue[0]);
    advanceRun(run, game.rows[1].at - run.elapsed, correct);
    advanceRun(run, game.rows[2].at - run.elapsed, 3);
    expect(run.lives).toBe(3);
    expect(run.refugeStreak).toBe(1);
    expect(run.combo).toBe(1);
  });

  test('even the hardest layout leaves a board-free row between board rows', () => {
    const count = game.rows.length;
    const boards = (step: number) =>
      [0, 1, 2].some((lane) => postureAt(step % count, lane, Math.floor(step / count)) > 0);
    for (let step = 0; step < count * 7; step++) {
      expect(boards(step) && boards(step + 1)).toBe(false);
    }
  });

  test('flight starts at the entered lane and a skipped ring leaves life and the queue intact', () => {
    const run = createRun(11);
    run.next = game.rows.findIndex((row) => inSpace(row.at));
    run.elapsed = game.spaceStart - 0.01;
    run.combo = 4;
    const target = run.queue[0];
    advanceRun(run, 0.02, 0);
    expect(run.flightX).toBeCloseTo(path(spaceStart, lanePosition(0)).x - path(spaceStart, 0).x);
    run.flightX = -5.1;
    advanceRun(run, game.rows[run.next].at - run.elapsed + 0.001, 0);
    expect(run.lives).toBe(3);
    expect(run.combo).toBe(0);
    expect(run.queue[0]).toBe(target);
    const wrong = run.gates[run.next].findIndex((symbol) => symbol !== target);
    const ring = star(run.next, wrong);
    run.flightX = ring.x;
    run.flightY = ring.y;
    advanceRun(run, game.rows[run.next].at - run.elapsed + 0.001, 0);
    expect(run.lives).toBe(2);
  });

  test('randomized course sections keep exactly one lane width perpendicular to travel', () => {
    for (const phase of [0, 1.7, 4.2]) {
      const curved = createPath(phase);
      for (const distance of [20, 80, 160, 190, 224, 360]) {
        const center = curved(distance, 0);
        const side = curved(distance, 1);
        const sx = side.x - center.x;
        const sy = side.y - center.y;
        const before = curved(distance - 0.001, 0);
        const after = curved(distance + 0.001, 0);
        expect(Math.hypot(sx, sy, side.z)).toBeCloseTo(game.laneWidth, 8);
        expect(
          (sx * (after.x - before.x) + sy * (after.y - before.y)) / 0.002 - side.z,
        ).toBeCloseTo(0, 6);
      }
    }
    expect(createPath(0)(80, 0)).not.toEqual(createPath(1.7)(80, 0));
  });

  test('continues gaining speed with every clear after the unlock', () => {
    expect(runPace({ combo: 1, cleared: 1 })).toBeGreaterThan(runPace({ combo: 0, cleared: 0 }));
    expect(runPace({ combo: 8, cleared: 8 })).toBeCloseTo(1.16);
    expect(runPace({ combo: 9, cleared: 9 })).toBeCloseTo(1.1725);
    expect(runPace({ combo: 50, cleared: 50 })).toBeCloseTo(1.685);
    expect(runPace({ combo: 0, cleared: 100 })).toBeCloseTo(2.15);
    expect(runPace({ combo: 500, cleared: 500 })).toBeGreaterThan(
      runPace({ combo: 50, cleared: 50 }),
    );
  });

  test('lands in the lane closest to the exit position after changing sides in flight', () => {
    const run = createRun(11);
    const center = path(spaceEnd, 0);
    const right = path(spaceEnd, 1);
    run.elapsed = game.spaceEnd - 0.01;
    run.next = game.rows.findIndex((row) => row.at > game.spaceEnd);
    run.flightX = right.x - center.x;
    run.flightY = right.y - center.y;
    expect(advanceRun(run, 0.02, 0)).toBe(2);
    for (const phase of [0, 1.7, 4.2]) {
      const sample = createPath(phase);
      const origin = sample(spaceEnd, 0);
      for (const lane of [0, 1, 2]) {
        const point = sample(spaceEnd, lane - 1);
        expect(flightLandingLane(point.x - origin.x, point.y - origin.y, sample)).toBe(lane);
      }
    }
  });

  test('lane easing is frame-rate independent and flight uses spatial bounds', () => {
    const first = smoothLane(0, 0, 1, 0.04);
    const second = smoothLane(first.position, first.velocity, 1, 0.06);
    expect(second.position).toBeCloseTo(smoothLane(0, 0, 1, 0.1).position);
    expect(first.position).toBeGreaterThan(0);
    expect(second.position).toBeLessThan(1);
    const point = star(8, 2);
    expect(flightLane(8, point.x, point.y)).toBe(2);
    expect(flightLane(8, -20, 20)).toBe(-1);
  });
});
