import game from '../../unity/Assets/FroCache/Resources/Runner.json';

export function travel(elapsed: number) {
  return game.speed * elapsed;
}

export const cycle = game.speed * game.duration;

export function lapTime(elapsed: number) {
  return elapsed % game.duration;
}

export function orbitRadius(lap: number) {
  return game.flightRadius - Math.min(0.38, lap * 0.12);
}

export function inSpace(at: number) {
  return at >= game.spaceStart && at < game.spaceEnd;
}

function ramp(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

const forkStart = travel(game.forkStart);
const forkEnd = travel(game.forkEnd);
export const spaceStart = travel(game.spaceStart);
export const spaceEnd = travel(game.spaceEnd);

export function split(distance: number) {
  return ramp((distance - forkStart + 15) / 24) * ramp((forkEnd + 4 - distance) / 26);
}

export function createPath(phase: number) {
  const slope = (Math.PI * 2) / cycle;
  const x0 = 6.8 * Math.sin(phase) + 2.1 * Math.sin(-phase);
  const y0 = 5.3 * Math.sin(phase * 0.7) + 1.7 * Math.sin(phase);
  return (distance: number, lane: number) => {
    const angle = distance * slope;
    const a = angle * 3 + phase;
    const b = angle * 7 - phase;
    const c = angle * 4 + phase * 0.7;
    const d = angle * 9 + phase;
    const x = 6.8 * Math.sin(a) + 2.1 * Math.sin(b) - x0;
    const y = 5.3 * Math.sin(c) + 1.7 * Math.sin(d) - y0;
    const dx = slope * (20.4 * Math.cos(a) + 14.7 * Math.cos(b));
    const dy = slope * (21.2 * Math.cos(c) + 15.3 * Math.cos(d));
    const roll = 0.24 * Math.sin(angle * 5 - phase) + 1.0 * split(distance);
    const right = 1 / Math.hypot(1, dx);
    const up = right / Math.hypot(1, dx, dy);
    const across = Math.cos(roll) * right;
    const raised = Math.sin(roll) * up;
    const offset = lane * game.laneWidth;
    return {
      x: x + offset * (across - dx * dy * raised),
      y: y + offset * ((1 + dx * dx) * raised),
      z: offset * (dx * across + dy * raised),
    };
  };
}

export const path = createPath(Math.random() * Math.PI * 2);

export function star(row: number, lane: number) {
  return {
    x: (lane - 1) * 2.8 + 0.4 * Math.sin(row * 2 + lane),
    y: [-1.8, 0, 1.8][(row + lane) % 3],
  };
}

export function flightLane(row: number, x: number, y: number, lap = 0) {
  let nearest = -1;
  let best = (orbitRadius(lap) - 0.08) ** 2;
  for (let lane = 0; lane < 3; lane++) {
    const point = star(row, lane);
    const squared = (point.x - x) ** 2 + (point.y - y) ** 2;
    if (squared < best) {
      nearest = lane;
      best = squared;
    }
  }
  return nearest;
}

export function flightLandingLane(x: number, y: number, sample = path) {
  const center = sample(spaceEnd, 0);
  let nearest = 1;
  let best = x * x + y * y;
  for (const lane of [0, 2]) {
    const point = sample(spaceEnd, lane - 1);
    const dx = point.x - center.x - x;
    const dy = point.y - center.y - y;
    const distance = dx * dx + dy * dy;
    if (distance < best) {
      nearest = lane;
      best = distance;
    }
  }
  return nearest;
}

export function lanePosition(lane: number) {
  return lane < 0 ? -game.refugeOffset : lane > 2 ? game.refugeOffset : lane - 1;
}

export function smoothLane(position: number, velocity: number, target: number, delta: number) {
  const offset = position - target;
  const response = game.laneResponse;
  const decay = Math.exp(-response * delta);
  const slope = velocity + response * offset;
  return {
    position: target + (offset + slope * delta) * decay,
    velocity: (velocity - response * slope * delta) * decay,
  };
}
