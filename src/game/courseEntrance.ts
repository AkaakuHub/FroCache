import { type Group, MathUtils, type Vector3 } from 'three';

export function entranceStep(progress: number, start: number, end: number) {
  return MathUtils.smoothstep(progress, start, end);
}

export const gateEntranceTiming = { start: 0.3, end: 0.82, stagger: 0.0013, limit: 0.13 };

export function gateEntrance(progress: number, distanceAhead: number) {
  const { start, end, stagger, limit } = gateEntranceTiming;
  const delay = MathUtils.clamp(distanceAhead * stagger, 0, limit);
  return entranceStep(progress, start + delay, end + delay);
}

export function createCourseArrival(
  road: Group,
  shoulders: { arrive: (position: Vector3, progress: number) => void },
  backdrop: { arrive: (sky: number, sun: number) => void },
) {
  let previous = -1;
  return (progress: number) => {
    if (progress === previous) return;
    previous = progress;
    const floor = entranceStep(progress, 0.06, 0.72);
    road.position.set(-12 * (1 - floor), -1.6 * (1 - floor), 0);
    road.visible = floor > 0;
    shoulders.arrive(road.position, entranceStep(progress, 0.24, 0.88));
    backdrop.arrive(entranceStep(progress, 0, 0.72), entranceStep(progress, 0.28, 0.91));
  };
}
