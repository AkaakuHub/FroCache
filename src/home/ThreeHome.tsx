import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { preload } from 'react-dom';
import streaks from '../../unity/Assets/FroCache/Resources/RunnerArt/streaks.png';
import { initialAvatar, rememberAvatar } from '../assets/avatarPreference';
import { useDemo } from '../assets/useDemo';
import type { PreparedCourse } from '../game/runnerScene';
import type { StageControl } from '../stage/Stage';
import { Home, preloadRunner } from './Home';

const Stage = lazy(() => import('../stage/Stage').then(({ Stage }) => ({ default: Stage })));

export default function ThreeHome({ engine }: { engine: 'ual' | 'conversion' }) {
  const demo = useDemo(engine);
  const [avatar, setAvatar] = useState(initialAvatar);
  const [rendererReady, setRendererReady] = useState(false);
  const [assetsStarted, setAssetsStarted] = useState(false);
  const stage = useRef<StageControl>(null);
  const runnerWorld = useCallback(() => stage.current?.world(), []);
  const warmAvatar = useCallback(
    (
      course: PreparedCourse,
      model: Parameters<PreparedCourse['warmAvatar']>[0],
      signal: AbortSignal,
    ) => {
      const preview = stage.current;
      const placement = preview?.placement();
      if (!preview || !placement) throw new Error('アバターのステージがありません。');
      preload(streaks, { as: 'image', fetchPriority: 'low' });
      return course.warmAvatar(model, placement, preview.prepareFrame, signal);
    },
    [],
  );
  const load = useRef(demo.run);

  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        setAssetsStarted(true);
        void load.current(initialAvatar());
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  async function chooseAvatar(id: typeof avatar) {
    if (!(await demo.run(id))) return;
    setAvatar(id);
    rememberAvatar(id);
  }

  const busy = !assetsStarted || demo.active;
  const avatarStage = demo.avatar.stage;
  const prepareScene =
    demo.model !== undefined ||
    (avatarStage !== undefined && avatarStage !== 'cache-check' && avatarStage !== 'queue');
  useEffect(() => {
    if (prepareScene) void preloadRunner().catch(() => {});
  }, [prepareScene]);
  const clip = demo.model?.animations.find((animation) => animation.name === 'Standing@loop');
  const running = demo.model?.animations.find((animation) => animation.name === 'Running@loop');
  const loading = demo.active || (!demo.model && !demo.error) ? demo.avatar : undefined;
  const available = loading?.received ?? 0;
  const progress = loading && {
    label:
      engine === 'conversion'
        ? loading.stage === 'decode'
          ? 'AssetBundleを変換'
          : 'AssetBundleを取得'
        : loading.stage === 'validate'
          ? 'SHA-256検証'
          : loading.stage === 'decode'
            ? 'GLBデコード'
            : loading.stage === 'transfer'
              ? available < loading.size
                ? 'アセット受信'
                : 'OPFSに保存'
              : 'マニフェスト・OPFSを確認',
    value:
      loading.stage === 'transfer' && loading.size > 0 && available < loading.size
        ? (100 * available) / loading.size
        : undefined,
  };
  return (
    <Home
      engine={engine}
      controls={{
        avatar,
        busy,
        ready: Boolean(demo.model),
        message: demo.error ?? '',
        progress,
        chooseAvatar: (id) => void chooseAvatar(id),
      }}
      model={demo.model}
      runnerWorld={runnerWorld}
      warmAvatar={warmAvatar}
      rendererReady={rendererReady}
      prepareGame={() => stage.current?.handoff(running) ?? false}
      stage={() =>
        prepareScene && (
          <Suspense fallback={null}>
            <Stage
              ref={stage}
              model={demo.model?.scene}
              clip={clip}
              running={running}
              onRenderer={setRendererReady}
            />
          </Suspense>
        )
      }
    />
  );
}
