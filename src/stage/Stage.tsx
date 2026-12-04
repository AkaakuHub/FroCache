import { type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { AnimationClip, Object3D } from 'three';
import { record } from '../diagnostics/log';
import { createStage, type StageHandoff, type StagePlacement } from './scene';
import type { StageWorld } from './world';

export type StageControl = {
  handoff: (running: AnimationClip | undefined) => StageHandoff | null;
  world: () => StageWorld | null;
  prepareFrame: ReturnType<typeof createStage>['prepareFrame'];
  placement: () => StagePlacement | undefined;
};

type Props = {
  ref?: Ref<StageControl>;
  running?: AnimationClip;
  model?: Object3D;
  clip?: AnimationClip;
  onRenderer?: (ready: boolean) => void;
};

export function Stage({ ref, model, clip, running, onRenderer }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<ReturnType<typeof createStage> | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!host.current) return;
    try {
      stage.current = createStage(host.current);
      onRenderer?.(true);
    } catch (cause) {
      record('avatar.context-error', cause instanceof Error ? cause.message : String(cause));
      setError(true);
    }
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, [onRenderer]);

  useImperativeHandle(
    ref,
    () => ({
      handoff: (running) => stage.current?.handoff(running) ?? null,
      world: () => stage.current,
      prepareFrame(draw, signal) {
        if (!stage.current) return Promise.reject(new Error('ステージの描画を利用できません。'));
        return stage.current.prepareFrame(draw, signal);
      },
      placement: () => stage.current?.placement,
    }),
    [],
  );

  useEffect(() => {
    stage.current?.setModel(model);
    stage.current?.prepareRunning(running);
    stage.current?.setClip(clip);
  }, [clip, model, running]);

  return (
    <div className="stage">
      <div className="stage-canvas" ref={host} role="img" aria-label="3Dアバターのステージ" />
      {error && (
        <p className="stage-status" role="alert">
          WebGL2を初期化できませんでした。
        </p>
      )}
    </div>
  );
}
