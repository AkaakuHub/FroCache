import type { AvatarId } from '../assets/catalog';

export const unityAssetPlatforms = ['android', 'ios'] as const;
export type UnityAssetPlatform = (typeof unityAssetPlatforms)[number];

export function avatarBundleName(platform: UnityAssetPlatform, id: AvatarId) {
  return `frocache-${platform}-${id}.bundle`;
}
