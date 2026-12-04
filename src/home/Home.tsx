import { Navigation } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { type AvatarId, demoAssets } from '../assets/catalog';
import { record } from '../diagnostics/log';
import type { PreparedCourse } from '../game/runnerScene';
import type { Avatar } from '../stage/decodeAvatar';
import type { StageHandoff } from '../stage/scene';
import type { StageWorld } from '../stage/world';
import { AvatarPortraits } from './AvatarPortraits';
import { AvatarProgress, type LoadProgress } from './AvatarProgress';
import { type HomeEngine, HomeHeader } from './HomeHeader';
import { StageField } from './StageField';
import './field.css';
import './deck.css';

export const preloadRunner = () => import('../game/RunnerGame');
type RunnerComponent = Awaited<ReturnType<typeof preloadRunner>>['default'];
type CourseWarmup = { result: Promise<PreparedCourse | undefined>; course?: PreparedCourse };

export type HomeControls = {
  avatar: AvatarId;
  ready: boolean;
  busy: boolean;
  message: string;
  progress?: LoadProgress;
  chooseAvatar: (id: AvatarId) => void;
};

export function Home({
  controls,
  engine,
  stage,
  model,
  nativeGame,
  prepareGame,
  runnerWorld,
  warmAvatar,
  rendererReady = true,
}: {
  controls: HomeControls;
  engine: HomeEngine;
  stage: () => ReactNode;
  model?: Avatar;
  nativeGame?: { playing: boolean; start: () => void };
  prepareGame?: () => boolean | StageHandoff | Promise<boolean | StageHandoff>;
  runnerWorld?: () => StageWorld | null | undefined;
  warmAvatar?: (course: PreparedCourse, model: Avatar, signal: AbortSignal) => Promise<void>;
  rendererReady?: boolean;
}) {
  const [RunnerGame, setRunnerGame] = useState<RunnerComponent>();
  const playing = RunnerGame !== undefined || Boolean(nativeGame?.playing);
  const [handoff, setHandoff] = useState<StageHandoff>();
  const [courseReady, setCourseReady] = useState(!runnerWorld);
  const [warmedAvatar, setWarmedAvatar] = useState<Avatar>();
  const [preparedCourse, setPreparedCourse] = useState<PreparedCourse>();
  const warming = useRef<CourseWarmup | null>(null);
  const [launchError, setLaunchError] = useState('');
  const departControl = useRef<HTMLButtonElement>(null);
  const restoreStartFocus = useRef(false);

  const loading = controls.progress !== undefined;
  useEffect(() => {
    record(loading ? 'avatar.loading' : controls.ready ? 'avatar.ready' : 'avatar.idle', engine);
  }, [loading, controls.ready, engine]);
  useEffect(() => {
    if (controls.message) record('avatar.notice', controls.message);
  }, [controls.message]);

  const prepareCourse = useCallback(() => {
    const world = runnerWorld?.();
    if (!world) return Promise.reject(new Error('WebGL2を初期化できませんでした。'));
    if (warming.current) return warming.current.result;
    const entry: CourseWarmup = {
      result: preloadRunner().then(async ({ createRunnerScene }) => {
        if (warming.current !== entry) return undefined;
        const course = createRunnerScene(world);
        entry.course = course;
        try {
          await course.warm();
          return course;
        } catch (error) {
          course.dispose();
          entry.course = undefined;
          throw error;
        }
      }),
    };
    warming.current = entry;
    return entry.result;
  }, [runnerWorld]);

  useEffect(() => {
    if (playing || courseReady || !runnerWorld || !rendererReady) return;
    let waiting = true;
    const schedule = requestAnimationFrame(() => {
      void prepareCourse()
        .then(() => {
          if (waiting) setCourseReady(true);
        })
        .catch((error: unknown) => {
          if (!waiting) return;
          record('game.prewarm-error', String(error));
          setLaunchError('ゲームの描画を準備できませんでした。');
        });
    });
    return () => {
      waiting = false;
      cancelAnimationFrame(schedule);
    };
  }, [courseReady, playing, prepareCourse, rendererReady, runnerWorld]);

  useEffect(
    () => () => {
      warming.current?.course?.dispose();
      warming.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!model && warmedAvatar) setWarmedAvatar(undefined);
    if (!courseReady || !warmAvatar || !model || model === warmedAvatar || playing) return;
    const course = warming.current?.course;
    if (!course) return;
    const request = new AbortController();
    const frame = requestAnimationFrame(() => {
      void Promise.resolve()
        .then(() => warmAvatar(course, model, request.signal))
        .then(() => {
          if (!request.signal.aborted) setWarmedAvatar(model);
        })
        .catch((error: unknown) => {
          if (request.signal.aborted) return;
          record('game.prewarm-error', String(error));
          setLaunchError('ゲームの描画を準備できませんでした。');
        });
    });
    return () => {
      request.abort();
      cancelAnimationFrame(frame);
    };
  }, [courseReady, model, playing, warmAvatar, warmedAvatar]);

  const gameReady = playing || (courseReady && (!warmAvatar || (model && warmedAvatar === model)));
  useEffect(() => {
    if (!restoreStartFocus.current || playing || !gameReady || controls.busy || !controls.ready)
      return;
    restoreStartFocus.current = false;
    if (document.activeElement === document.body) departControl.current?.focus();
  }, [playing, gameReady, controls.busy, controls.ready]);

  return (
    <main className="home">
      <section
        className="home-world"
        data-departing={playing}
        data-unity-playing={nativeGame?.playing}
        data-shared-transition={Boolean(runnerWorld)}
        aria-label="アバターのホーム"
      >
        <StageField />
        <HomeHeader engine={engine} />

        <div className="home-shadow" aria-hidden="true" />
        {stage()}
        {controls.progress !== undefined && <AvatarProgress {...controls.progress} />}

        <div className="home-identity">
          <div className="home-location">アバター</div>
          <h2>{demoAssets[controls.avatar].name}</h2>
          {(controls.message || launchError) && (
            <p role="status">{controls.message || launchError}</p>
          )}
          {!controls.busy && !controls.ready && (
            <button
              className="home-retry"
              type="button"
              onClick={() => controls.chooseAvatar(controls.avatar)}
            >
              アバターを読み込む
            </button>
          )}
          <AvatarPortraits
            avatar={controls.avatar}
            busy={controls.busy}
            choose={(id) => {
              if (id !== controls.avatar || !controls.ready) controls.chooseAvatar(id);
            }}
          />
        </div>

        <div className="home-actions">
          <div className="expedition">
            <button
              className="home-command depart-control"
              type="button"
              ref={departControl}
              disabled={playing || !controls.ready || controls.busy || !gameReady}
              onClick={async (event) => {
                const world = event.currentTarget.closest<HTMLElement>('.home-world');
                world?.style.removeProperty('--entrance-progress');
                world?.style.removeProperty('--home-turn');
                setLaunchError('');
                try {
                  if (nativeGame) {
                    nativeGame.start();
                    return;
                  }
                  const course = warming.current?.course;
                  if (!course) throw new Error('コースの準備が終わっていません。');
                  const { default: Game } = await preloadRunner();
                  const preparation = prepareGame?.();
                  const prepared = preparation instanceof Promise ? await preparation : preparation;
                  if (prepared === false) {
                    setLaunchError('ゲームを開始できませんでした。');
                    return;
                  }
                  if (typeof prepared === 'object')
                    setHandoff({ ...prepared, entranceTarget: world });
                  if (course) setPreparedCourse(course);
                  record('game.open', engine);
                  setRunnerGame(() => Game);
                } catch (error) {
                  record(
                    'game.prepare-error',
                    error instanceof Error ? error.message : String(error),
                  );
                  setLaunchError('ゲームを開始できませんでした。');
                } finally {
                  if (warming.current && !warming.current.course) warming.current = null;
                }
              }}
            >
              <Navigation size={23} aria-hidden="true" />
              {controls.ready && !gameReady && !launchError ? 'ゲームを準備中' : 'ゲーム開始'}
            </button>
          </div>
        </div>
        <a
          className="avatar-credit"
          href="https://unity3d.jp/unity-chan_contents/license.php?lang=ja"
        >
          © Unity Technologies Japan/UCL
        </a>
        {RunnerGame && (
          <RunnerGame
            avatar={controls.avatar}
            model={model}
            handoff={handoff}
            preparedCourse={preparedCourse}
            close={() => {
              record('game.close', engine);
              setRunnerGame(undefined);
              setHandoff(undefined);
              setPreparedCourse(undefined);
              setWarmedAvatar(undefined);
              restoreStartFocus.current = true;
            }}
          />
        )}
      </section>
    </main>
  );
}
