import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { AvatarId } from '../assets/catalog';
import { record } from '../diagnostics/log';
import { disposeMeshes } from '../stage/avatarGeometry';
import type { Avatar } from '../stage/decodeAvatar';
import type { StageHandoff } from '../stage/scene';
import { inSpace, lapTime } from './course';
import { FlightControls } from './flightControls';
import { RunnerHud } from './RunnerHud';
import {
  type Action,
  advanceRun,
  createRun,
  game,
  isFalling,
  Jump,
  knockoutProgress,
  laneAfter,
  runPace,
  Slide,
} from './runner';
import { fetchAvatar } from './runnerAvatar';
import { createRunnerScene, type PreparedCourse } from './runnerScene';
import { captureRenderedGameFrame } from './scoreImage';

export { createRunnerScene };

import './runner.css';

const keys = new Map<string, 'left' | 'right' | 'up' | 'down'>([
  ['arrowleft', 'left'],
  ['a', 'left'],
  ['arrowright', 'right'],
  ['d', 'right'],
  ['arrowup', 'up'],
  ['w', 'up'],
  ['arrowdown', 'down'],
  ['s', 'down'],
] as const);
type Phase = 'loading' | 'live' | 'result';

export default function RunnerGame({
  avatar,
  model,
  handoff,
  preparedCourse,
  close,
}: {
  avatar: AvatarId;
  model?: Avatar;
  handoff?: StageHandoff;
  preparedCourse?: PreparedCourse;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    used: boolean;
    floating: boolean;
  } | null>(null);
  const lane = useRef(1);
  const held = useRef(new Set<string>());
  const flight = useRef(new FlightControls());
  const run = useRef(createRun(1));
  const displayed = useRef(0);
  const mode = useRef<Phase>('loading');
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState('');
  const [hud, setHud] = useState(() => createRun(1));
  const [resultFrame, setResultFrame] = useState<HTMLCanvasElement | null>();

  const begin = useCallback((next = createRun()) => {
    run.current = next;
    displayed.current = 0;
    lane.current = 1;
    drag.current = null;
    held.current.clear();
    flight.current.reset();
    record('game.start');
    mode.current = 'live';
    setResultFrame(undefined);
    setHud(run.current);
    setPhase('live');
  }, []);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    function release() {
      drag.current = null;
      held.current.clear();
      flight.current.reset();
    }
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', release);
    return () => {
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', release);
    };
  }, []);

  useEffect(() => {
    if (phase === 'live') field.current?.focus({ preventScroll: true });
    else if (phase === 'result') primary.current?.focus({ preventScroll: true });
  }, [phase]);

  useEffect(() => {
    if (!field.current) return;
    let stage: ReturnType<typeof createRunnerScene>;
    try {
      stage = preparedCourse ?? createRunnerScene(handoff);
      stage.attach(
        field.current,
        (delta, entering) => {
          const active = mode.current === 'live';
          const state = run.current;
          if (active && !entering && !document.hidden) {
            const fall = state.fellAt;
            const pace = runPace(state);
            if (state.lives > 0 && inSpace(lapTime(state.elapsed)) && !isFalling(state)) {
              const down = (key: string, arrow: string) =>
                Number(held.current.has(key) || held.current.has(arrow));
              flight.current.advance(
                state,
                down('d', 'arrowright') - down('a', 'arrowleft'),
                down('w', 'arrowup') - down('s', 'arrowdown'),
                delta,
                pace,
              );
            } else flight.current.reset();
            lane.current = advanceRun(state, delta * pace, lane.current);
            const floating = inSpace(lapTime(state.elapsed));
            if (fall !== state.fellAt) lane.current = 1;
            else if (floating) lane.current = Math.max(0, Math.min(2, lane.current));
            const frame = state.next * 2 + Number(floating);
            if (frame !== displayed.current) {
              displayed.current = frame;
              setHud({ ...state });
            }
            if (knockoutProgress(state) === 1) {
              record('game.finish');
              mode.current = 'result';
              captureRenderedGameFrame(
                () => handoff?.renderer.domElement ?? field.current?.querySelector('canvas'),
                setResultFrame,
              );
              setHud({ ...state });
              setPhase('result');
            }
          }
          stage.draw(state, lane.current, mode.current === 'live', delta);
        },
        handoff,
      );
    } catch {
      handoff?.restore();
      record('game.context-error');
      setError('WebGL2でステージを開けませんでした。');
      return;
    }
    const request = new AbortController();
    if (model) {
      try {
        stage.setAvatar(model, false);
        begin(stage.initialRun);
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : 'アバターを読み込めませんでした。');
      }
    } else {
      void fetchAvatar(avatar, request.signal)
        .then((gltf) => {
          if (request.signal.aborted) disposeMeshes(gltf.scene);
          else {
            stage.setAvatar(gltf, true);
            begin(stage.initialRun);
          }
        })
        .catch(() => {
          if (!request.signal.aborted) setError('アバターを読み込めませんでした。');
        });
    }
    return () => {
      request.abort();
      if (preparedCourse) stage.detach();
      else stage.dispose();
    };
  }, [avatar, begin, handoff, model, preparedCourse]);

  function move(direction: number) {
    if (mode.current !== 'live' || run.current.lives === 0 || isFalling(run.current)) return;
    lane.current = laneAfter(lane.current, direction);
  }

  function arm(action: Action) {
    if (mode.current !== 'live' || run.current.lives === 0 || isFalling(run.current)) return;
    run.current.action = action;
  }

  function key(event: KeyboardEvent<HTMLDialogElement>) {
    if (mode.current !== 'live' || event.altKey || event.metaKey || event.ctrlKey) return;
    const input = event.key.toLowerCase();
    const direction = keys.get(input);
    if (!direction) return;
    event.preventDefault();
    if (event.repeat || held.current.has(input)) return;
    held.current.add(input);
    if (inSpace(lapTime(run.current.elapsed))) return;
    if (direction === 'up' || direction === 'down') arm(direction === 'up' ? Jump : Slide);
    else move(direction === 'left' ? -1 : 1);
  }

  function capture(event: PointerEvent<HTMLElement>) {
    if (mode.current !== 'live' || event.button !== 0 || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      used: false,
      floating: inSpace(lapTime(run.current.elapsed)),
    };
  }

  function swipe(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId || run.current.lives === 0 || isFalling(run.current))
      return;
    const floating = inSpace(lapTime(run.current.elapsed));
    if (floating !== start.floating) {
      Object.assign(start, { x: event.clientX, y: event.clientY, floating, used: false });
      return;
    }
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    if (floating) {
      flight.current.drag(x, y, event.currentTarget.clientWidth, event.currentTarget.clientHeight);
      Object.assign(start, { x: event.clientX, y: event.clientY });
      return;
    }
    if (start.used) return;
    if (Math.max(Math.abs(x), Math.abs(y)) < game.swipeThreshold) return;
    start.used = true;
    if (Math.abs(x) >= Math.abs(y)) move(Math.sign(x));
    else arm(y < 0 ? Jump : Slide);
  }

  function release(event: PointerEvent<HTMLElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }

  return (
    <dialog
      ref={dialog}
      className="runner-game"
      data-shared-canvas={Boolean(handoff)}
      data-phase={phase}
      aria-label={game.title}
      onClose={close}
      onKeyDown={key}
      onKeyUp={(event) => held.current.delete(event.key.toLowerCase())}
    >
      <section
        ref={field}
        className="runner-field"
        tabIndex={-1}
        aria-label={inSpace(lapTime(hud.elapsed)) ? '宇宙区間' : '3Dステージ'}
        onPointerDown={capture}
        onPointerMove={swipe}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onContextMenu={(event) => event.preventDefault()}
      />
      {phase === 'live' && hud.lives > 0 && <div className="runner-streaks" aria-hidden="true" />}
      {hud.lives === 0 && <div className="runner-knockout" aria-hidden="true" />}
      {hud.lives < 3 && <div key={hud.lives} className="runner-impact" aria-hidden="true" />}
      <RunnerHud
        hud={hud}
        finished={phase === 'result'}
        resultFrame={resultFrame}
        primary={primary}
        close={() => dialog.current?.close()}
        restart={() => begin()}
      />
      {error && (
        <p className="runner-alert" role="alert">
          {error}
        </p>
      )}
      {phase === 'loading' && !error && (
        <p className="runner-alert" role="status">
          読み込み中
        </p>
      )}
    </dialog>
  );
}
