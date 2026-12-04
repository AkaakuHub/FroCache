import game from '../../unity/Assets/FroCache/Resources/Runner.json';

import {
  flightLandingLane,
  flightLane,
  inSpace,
  lanePosition,
  lapTime,
  path,
  spaceStart,
} from './course';

export { travel } from './course';
export { game };
export const Jump = 1;
export const Slide = 2;
export type Action = 0 | typeof Jump | typeof Slide;

export function laneAfter(lane: number, direction: number) {
  return Math.max(-1, Math.min(3, lane + direction));
}

function randomStep(value: number) {
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  return value >>> 0;
}

export function createRun(seed = Math.floor(Math.random() * 0xffffffff) + 1) {
  let random = seed;
  const gates = game.rows.map(() => {
    const order = [0, 1, 2];
    for (let tail = 2; tail > 0; tail--) {
      random = randomStep(random);
      const other = random % (tail + 1);
      [order[tail], order[other]] = [order[other], order[tail]];
    }
    return order;
  });
  const queue = Array.from({ length: 4 }, () => {
    random = randomStep(random);
    return random % 3;
  });
  return {
    elapsed: 0,
    combo: 0,
    lives: 3,
    gates,
    queue,
    random,
    refugeStreak: 0,
    strainedLane: 1,
    fellAt: -Infinity,
    fellGate: -1,
    fellLane: 1,
    protectedGate: false,
    flightX: 0,
    flightY: 0,
    next: 0,
    cleared: 0,
    action: 0 as Action,
    lastAction: 0 as Action,
  };
}

export type Run = ReturnType<typeof createRun>;

export function refugeWarning(run: Run, lane: number) {
  if (!run.refugeStreak || inSpace(game.rows[run.next % game.rows.length].at)) return -1;
  return refugePanel(run.next, lane === -1 || lane === 3 ? lane : run.strainedLane);
}

export function refugePanel(gate: number, lane: number) {
  return gate < 0 ? -1 : (gate % game.rows.length) * 2 + Number(lane > 2);
}

export function runPace({ combo, cleared }: Pick<Run, 'combo' | 'cleared'>) {
  const comboBonus = Math.min(combo, game.comboSpeedLimit) * game.comboSpeedPerGate;
  const extraClears = Math.max(0, cleared - game.speedUnlockAt);
  return 1 + comboBonus + extraClears * game.speedPerClearAfterUnlock;
}

function allows(requirement: number, action: Action) {
  return requirement === 0 || requirement === action;
}

export function steerFlight(run: Run, x: number, y: number) {
  run.flightX = Math.max(-4.65, Math.min(4.65, run.flightX + x));
  run.flightY = Math.max(-2.7, Math.min(2.7, run.flightY + y));
}

export function postureAt(index: number, lane: number, lap: number) {
  if (index % 2 === 0 || inSpace(game.rows[index].at)) return 0;
  const authored = game.rows[index].postures[lane];
  if (authored > 0 || lap === 0) return authored;
  return (index * 2 + lane) % 6 < Math.min(lap, 4) ? 1 + ((index + lane) % 2) : 0;
}

export function gateTime(index: number) {
  return (
    game.rows[index % game.rows.length].at + Math.floor(index / game.rows.length) * game.duration
  );
}

export function isFalling(run: Run) {
  return run.elapsed - run.fellAt < game.fallDuration;
}

export function knockoutProgress(run: Run) {
  if (run.lives > 0) return 0;
  return Math.min(1, (run.elapsed - gateTime(run.next - 1)) / game.knockoutDuration);
}

export function courseTime(run: Run) {
  if (run.lives > 0 || run.fellAt === gateTime(run.next - 1)) return run.elapsed;
  const end = gateTime(run.next - 1);
  return end + 0.34 * (1 - Math.exp(-5 * (run.elapsed - end)));
}

export function recoveryPose(run: Run) {
  const t = (run.elapsed - run.fellAt) / game.fallDuration;
  const drop = t < 0.4;
  const terminal = run.lives === 0 && run.fellAt === gateTime(run.next - 1);
  return {
    active: t < 1,
    lane: drop || terminal ? run.fellLane : 1,
    lift: t >= 1 ? 0 : drop ? -6 * (t / 0.4) ** 2 : 4 * ((1 - t) / 0.6) ** 2,
    visible:
      drop ||
      (!terminal &&
        (t >= 1
          ? !run.protectedGate || Math.floor(t * 7) % 2 === 0
          : Math.floor(t * 12) % 2 === 0)),
  };
}

export function advanceRun(run: Run, seconds: number, selectedLane: number) {
  if (run.lives === 0) {
    if (knockoutProgress(run) < 1) run.elapsed += seconds;
    return selectedLane;
  }
  const previous = lapTime(run.elapsed);
  run.elapsed += seconds;
  if (previous < game.spaceStart && lapTime(run.elapsed) >= game.spaceStart) {
    const center = path(spaceStart, 0);
    const entry = path(spaceStart, lanePosition(selectedLane));
    run.flightX = entry.x - center.x;
    run.flightY = entry.y - center.y;
    run.refugeStreak = 0;
  }
  if (inSpace(previous) && lapTime(run.elapsed) >= game.spaceEnd) {
    selectedLane = flightLandingLane(run.flightX, run.flightY);
  }
  while (run.lives > 0 && gateTime(run.next) <= run.elapsed) {
    const lap = Math.floor(run.next / game.rows.length);
    const index = run.next++ % game.rows.length;
    const row = game.rows[index];
    const floating = inSpace(row.at);
    const lane = floating ? flightLane(index, run.flightX, run.flightY, lap) : selectedLane;
    const action = floating ? 0 : run.action;
    if (run.protectedGate) {
      run.protectedGate = false;
    } else if (floating && lane < 0) {
      run.combo = 0;
    } else if (!floating && (lane < 0 || lane > 2)) {
      run.refugeStreak++;
      run.strainedLane = lane;
      if (run.refugeStreak === 2) {
        run.combo = 0;
        run.lives--;
        run.fellLane = lane;
        run.fellGate = run.next - 1;
        run.fellAt = gateTime(run.fellGate);
        run.refugeStreak = 0;
        run.protectedGate = run.lives > 0;
        selectedLane = 1;
      }
    } else if (
      lane >= 0 &&
      (floating || allows(postureAt(index, lane, lap), action)) &&
      run.gates[index][lane] === run.queue[0]
    ) {
      run.refugeStreak = 0;
      run.combo++;
      run.cleared++;
      run.random = randomStep(run.random);
      run.queue = [...run.queue.slice(1), run.random % 3];
    } else {
      run.refugeStreak = 0;
      run.combo = 0;
      run.lives--;
    }
    run.lastAction = action;
    run.action = 0;
  }
  return selectedLane;
}

export function pose(run: Run) {
  const next = gateTime(run.next);
  const ahead = next !== undefined && next - run.elapsed <= game.poseLead && run.action > 0;
  const at = ahead ? next : run.next > 0 ? gateTime(run.next - 1) : undefined;
  const action = ahead ? run.action : run.lastAction;
  const delta = at === undefined ? Infinity : run.elapsed - at;
  const phase = Math.max(0, 1 - Math.abs(delta) / (ahead ? game.poseLead : game.poseTail));
  return {
    lift: action === Jump ? 1.18 * Math.sin((phase * Math.PI) / 2) : 0,
    slide: action === Slide ? phase : 0,
  };
}
