import { useEffect, useRef, useState } from 'react';
import type { ContentArtifactLoadProgress } from 'unified-asset-loader/domain/contentArtifactLoadProgress';
import type { Avatar } from '../stage/decodeAvatar';
import type { AvatarId } from './catalog';
import { loadAvatar, prepareBrowserLoader } from './loader';
import { readManifest } from './manifest';

export type AvatarTransfer = {
  stage?: ContentArtifactLoadProgress['stage'];
  size: number;
  received: number;
};

const empty = { size: 0, received: 0 } satisfies AvatarTransfer;

export function useDemo(engine: 'ual' | 'conversion') {
  const [avatar, setAvatar] = useState<AvatarTransfer>(empty);
  const [model, setModel] = useState<Avatar>();
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string>();
  const pending = useRef<AbortController>(null);

  useEffect(() => () => pending.current?.abort(), []);

  async function run(id: AvatarId) {
    if (pending.current) return false;
    const controller = new AbortController();
    pending.current = controller;
    setActive(true);
    setError(undefined);
    setAvatar(empty);
    try {
      let result: Avatar;
      if (engine === 'conversion') {
        const { loadUnityAssetAvatar } = await import('../unityAssets/loadAvatar');
        result = await loadUnityAssetAvatar(id, controller.signal, (progress) => {
          if (!controller.signal.aborted) setAvatar(progress);
        });
      } else {
        const [manifest] = await Promise.all([
          readManifest(id, controller.signal),
          prepareBrowserLoader(),
        ]);
        setAvatar({ ...empty, size: manifest.size });
        const loaded = await loadAvatar(id, manifest, controller.signal, (progress) => {
          if (controller.signal.aborted) return;
          setAvatar((previous) => ({
            ...previous,
            stage: progress.stage,
            received: Math.max(previous.received, progress.networkReceivedBytes),
          }));
        });
        result = loaded.value;
      }
      controller.signal.throwIfAborted();
      setModel(result);
      return true;
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : String(cause));
      return false;
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setActive(false);
    }
  }

  return { avatar, model, active, error, run };
}
