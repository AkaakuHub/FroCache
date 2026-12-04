import { type PointerEvent, useEffect, useRef, useState } from 'react';
import layout from '../../unity/Assets/FroCache/Resources/HomeStage.json';
import { initialAvatar, rememberAvatar } from '../assets/avatarPreference';
import type { AvatarId } from '../assets/catalog';
import { RunnerHud } from '../game/RunnerHud';
import type { Run } from '../game/runner';
import { captureRenderedGameFrame } from '../game/scoreImage';
import { Home } from '../home/Home';
import { homeViewport } from '../stage/homeViewport';
import { startPlayer } from './player';
import '../game/runner.css';

type Report = {
  avatar: AvatarId | '';
  phase: 'idle' | 'loading' | 'ready' | 'cancelled' | 'error';
  message: string;
  loaded: number;
  expected: number;
};

type GameReport = Pick<Run, 'lives' | 'cleared' | 'queue'> & {
  phase: 'home' | 'live' | 'result';
};

declare global {
  interface WindowEventMap {
    'frocache-unity': CustomEvent<Report>;
    'frocache-unity-game': CustomEvent<GameReport>;
  }
}

export default function UnityHome() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const player = useRef<Awaited<ReturnType<typeof startPlayer>>>(null);
  const drag = useRef<{ id: number; x: number }>(null);
  const [report, setReport] = useState<Report>();
  const [game, setGame] = useState<GameReport>();
  const [resultFrame, setResultFrame] = useState<HTMLCanvasElement | null>();
  const [issue, setIssue] = useState('');
  const [started, setStarted] = useState(false);
  const [avatar, setAvatar] = useState(initialAvatar);
  const playing = game !== undefined && game.phase !== 'home';

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let disposed = false;
    const receive = ({ detail }: CustomEvent<Report>) => {
      setReport(detail);
      if (detail.phase === 'ready' && detail.avatar) {
        setAvatar(detail.avatar);
        rememberAvatar(detail.avatar);
      }
    };
    const receiveGame = ({ detail }: CustomEvent<GameReport>) => {
      setGame(detail);
      if (detail.phase === 'result') {
        // Unity reports from Update, before rendering the final frame in the same browser task.
        captureRenderedGameFrame(
          () => element,
          (frame) => {
            if (!disposed) setResultFrame(frame);
          },
        );
      } else setResultFrame(undefined);
    };
    window.addEventListener('frocache-unity', receive);
    window.addEventListener('frocache-unity-game', receiveGame);
    void startPlayer(element, () => {})
      .then((instance) => {
        if (disposed) {
          void instance.Quit();
          return;
        }
        player.current = instance;
        setStarted(true);
        instance.SendMessage('FroCache', 'LoadAsset', initialAvatar());
      })
      .catch((error: unknown) => {
        if (!disposed) setIssue(error instanceof Error ? error.message : String(error));
      });
    return () => {
      disposed = true;
      window.removeEventListener('frocache-unity', receive);
      window.removeEventListener('frocache-unity-game', receiveGame);
      const current = player.current;
      if (current) {
        player.current = null;
        element.dataset.retiring = 'true';
        void current.Quit();
      }
    };
  }, []);

  useEffect(() => {
    if (!started || playing || !slot.current || !canvas.current) return;
    const target = slot.current;
    const surface = canvas.current;
    function resize() {
      const view = homeViewport(target.getBoundingClientRect(), surface.getBoundingClientRect());
      if (view) player.current?.SendMessage('FroCache', 'SetHomeViewport', JSON.stringify(view));
    }
    const observer = new ResizeObserver(resize);
    observer.observe(target);
    observer.observe(surface);
    resize();
    return () => observer.disconnect();
  }, [started, playing]);

  useEffect(() => {
    if (game?.phase === 'result') primary.current?.focus({ preventScroll: true });
  }, [game?.phase]);

  function send(method: string, argument?: string) {
    player.current?.SendMessage('FroCache', method, argument);
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX };
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const height = event.currentTarget.clientHeight;
    if (height) {
      const degrees = ((current.x - event.clientX) * layout.orbitDegreesPerDragHeight) / height;
      send('OrbitAvatar', String(degrees));
    }
    current.x = event.clientX;
  }

  function release(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }

  function start(method: 'StartWebGame' | 'RestartWebGame') {
    send(method);
    canvas.current?.focus({ preventScroll: true });
  }

  const loading = report?.phase === 'loading';
  const expected = report?.expected ?? 0;
  const progress =
    issue || report?.phase === 'error'
      ? undefined
      : !started
        ? { label: 'Unityを起動' }
        : loading && report
          ? expected === 0
            ? { label: 'マニフェストを確認' }
            : report.loaded < expected
              ? { label: 'アセット受信', value: (100 * report.loaded) / expected }
              : { label: '検証・GLBデコード' }
          : undefined;

  return (
    <Home
      engine="unity"
      controls={{
        avatar,
        busy: !started || loading,
        ready: Boolean(report?.avatar),
        message: issue || report?.message || '',
        progress,
        chooseAvatar: (id) => send('LoadAsset', id),
      }}
      nativeGame={{ playing, start: () => start('StartWebGame') }}
      stage={() => (
        <>
          <div
            className="unity-canvas"
            ref={slot}
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={release}
            onPointerCancel={release}
            onLostPointerCapture={release}
            aria-hidden="true"
          />
          <canvas
            id="unity-canvas"
            ref={canvas}
            className="unity-stage-canvas"
            data-surface={playing ? 'unity-runner' : 'unity'}
            aria-label="Unityの3Dステージ"
            tabIndex={-1}
            onContextMenu={(event) => event.preventDefault()}
          />
          {playing && (
            <section
              className="runner-game unity-runner-ui"
              data-phase={game.phase}
              aria-label="光の回廊"
            >
              <RunnerHud
                hud={game}
                finished={game.phase === 'result'}
                resultFrame={resultFrame}
                primary={primary}
                close={() => send('StopWebGame')}
                restart={() => start('RestartWebGame')}
              />
            </section>
          )}
        </>
      )}
    />
  );
}
