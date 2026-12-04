import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';
import type { AvatarId } from '../assets/catalog';
import type { AvatarTransfer } from '../assets/useDemo';
import { record } from '../diagnostics/log';
import { decodeAvatar } from '../stage/decodeAvatar';
import { avatarBundleName } from './bundle';
import { decodeAvatarBundle } from './decodeBundle';
import { detectUnityAssetPlatform } from './platform';

export async function loadUnityAssetAvatar(
  id: AvatarId,
  signal: AbortSignal,
  report: (progress: AvatarTransfer) => void,
) {
  const platform = detectUnityAssetPlatform();
  record('avatar.bundle-platform', platform);
  const response = await fetch(`/assets/${avatarBundleName(platform, id)}`, { signal });
  if (!response.ok)
    throw new Error(`AssetBundleを取得できませんでした（HTTP ${response.status}）。`);
  const bytes = await response.arrayBuffer();
  report({ stage: 'decode', size: bytes.byteLength, received: bytes.byteLength });
  const { glb, textures } = await decodeAvatarBundle(id, bytes);
  signal.throwIfAborted();
  const maps = new Map(
    textures.map((source) => {
      if (source.dimension !== '2d' || source.rgba.byteLength !== source.width * source.height * 4)
        throw new Error(`Unityのテクスチャを読み込めませんでした（${source.name}）。`);
      const texture = new DataTexture(source.rgba, source.width, source.height);
      texture.name = source.name;
      texture.wrapS = RepeatWrapping;
      texture.wrapT = RepeatWrapping;
      texture.magFilter = LinearFilter;
      texture.minFilter = source.mipmaps.length > 0 ? LinearMipmapLinearFilter : LinearFilter;
      if (source.mipmaps.length > 0) {
        texture.mipmaps = [
          { data: source.rgba, width: source.width, height: source.height },
          ...source.mipmaps.map(({ rgba: data, width, height }) => ({ data, width, height })),
        ];
      }
      texture.needsUpdate = true;
      record('avatar.bundle-texture', `${source.name}: ${source.textureFormat}`);
      return [source.name, texture] as const;
    }),
  );
  return decodeAvatar(glb.buffer, maps);
}
