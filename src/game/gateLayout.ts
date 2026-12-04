import { MathUtils } from 'three';
import { cycle } from './course';
import { game, gateTime, type Run } from './runner';

export function createGateLayout(rows: readonly { distance: number }[]) {
  const levels = new Float64Array(rows.length).fill(-1);
  let previousRun: Run | undefined;
  let previousLap = -1;
  let fallingGate = -1;
  let fallProgress = 1;

  return {
    levels,
    get fallingRow() {
      return fallingGate % rows.length;
    },
    get fallProgress() {
      return fallProgress;
    },
    update(run: Run, lap: number, distance: number, daylight: number) {
      const passed = run.next - 1;
      const collapse = passed < 0 ? 1 : (run.elapsed - gateTime(passed)) / 0.34;
      const falling =
        collapse >= 0 && collapse < 1 && (passed === 0 || run.fellAt !== gateTime(passed - 1));
      const nextFallingGate = falling ? passed : -1;
      const nextFallProgress = falling ? collapse : 1;
      let changed =
        previousRun !== run ||
        previousLap !== lap ||
        fallingGate !== nextFallingGate ||
        fallProgress !== nextFallProgress;
      previousRun = run;
      previousLap = lap;
      fallingGate = nextFallingGate;
      fallProgress = nextFallProgress;

      const visibility = MathUtils.lerp(
        game.nightSight - game.cameraDistance + 6,
        game.viewDistance,
        daylight,
      );
      for (const [index, row] of rows.entries()) {
        const isFalling = index === fallingGate % rows.length;
        const offset = distance - row.distance;
        const level = isFalling ? Math.floor(passed / rows.length) : lap + Number(offset >= 0);
        const z = offset + (lap - level) * cycle;
        const visible =
          isFalling ||
          (z > -visibility &&
            z < 0 &&
            !(run.protectedGate && level * rows.length + index === run.next));
        const nextLevel = visible ? level : -1;
        if (levels[index] === nextLevel) continue;
        levels[index] = nextLevel;
        changed = true;
      }
      return changed;
    },
  };
}
