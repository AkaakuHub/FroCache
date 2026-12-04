import { expect, test } from 'bun:test';
import { Group } from 'three';
import { createEntranceClock, entranceProgress } from '../stage/viewportPose';
import { createCourseArrival, gateEntrance } from './courseEntrance';

test('the floor, shoulders and sky arrive separately and settle before play', () => {
  const road = new Group();
  let shoulder = 0;
  let sky = 0;
  let sun = 0;
  const animate = createCourseArrival(
    road,
    {
      arrive: (_position, progress) => {
        shoulder = progress;
      },
    },
    {
      arrive: (skyProgress, sunProgress) => {
        sky = skyProgress;
        sun = sunProgress;
      },
    },
  );
  animate(0);
  expect(road.visible).toBe(false);
  animate(0.22);
  expect(road.visible).toBe(true);
  expect(road.position.x).toBeLessThan(0);
  expect(shoulder).toBe(0);
  expect(sky).toBeGreaterThan(0);
  expect(sun).toBe(0);
  animate(0.8);
  expect(road.position.length()).toBe(0);
  expect(sky).toBe(1);
  expect(shoulder).toBeLessThan(1);
  expect(sun).toBeLessThan(1);
  animate(1);
  expect([shoulder, sky, sun]).toEqual([1, 1, 1]);
});

test('near gates land first and any gate is settled when the run starts', () => {
  expect(gateEntrance(0.35, 12)).toBeGreaterThan(0);
  expect(gateEntrance(0.35, 64)).toBe(0);
  expect(gateEntrance(0.86, 12)).toBe(1);
  expect(gateEntrance(0.86, 64)).toBeLessThan(1);
  expect(gateEntrance(1, 110)).toBe(1);
});

test('the course starts appearing during the turn and finishes after it', () => {
  expect(entranceProgress(0)).toEqual({ turn: 0, course: 0 });
  const overlap = entranceProgress(0.3);
  expect(overlap.turn).toBeLessThan(1);
  expect(overlap.course).toBeGreaterThan(0);
  const turned = entranceProgress(0.42);
  expect(turned.turn).toBe(1);
  expect(turned.course).toBeLessThan(1);
  expect(entranceProgress(0.7)).toEqual({ turn: 1, course: 1 });
});

test('ordinary frame intervals keep the authored entrance pace', () => {
  const advance = createEntranceClock();
  expect(advance(0.2)).toEqual({ time: 0, step: 0 });
  for (let frame = 1; frame <= 42; frame++) {
    const { time, step } = advance(1 / 60);
    expect(time).toBeCloseTo(frame / 60, 12);
    expect(step).toBeCloseTo(1 / 60, 12);
  }
});

test('a delayed frame preserves the first pose and only recovers time in following frames', () => {
  const advance = createEntranceClock();
  advance(0);
  expect(advance(0.25).step).toBeCloseTo(0.05, 12);
  expect(advance(1 / 60).step).toBeCloseTo(0.025, 12);
  let time = 0;
  const phases = new Set<string>();
  for (let frame = 0; frame < 14; frame++) {
    const sample = advance(0.08);
    expect(sample.step).toBeLessThanOrEqual(0.075000000001);
    const { turn, course } = entranceProgress(sample.time);
    if (turn < 1 && course > 0) phases.add('overlap');
    if (turn === 1 && course < 1) phases.add('course');
    time = sample.time;
  }
  expect(phases).toEqual(new Set(['overlap', 'course']));
  expect(entranceProgress(time)).toEqual({ turn: 1, course: 1 });
});
