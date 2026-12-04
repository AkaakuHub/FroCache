export const demoAssets = {
  'avatar-kohaku-summer': { alias: 'frocache:avatar-kohaku-summer', name: 'こはく' },
  'avatar-kohaku-winter': { alias: 'frocache:avatar-kohaku-winter', name: 'こはく' },
  'avatar-misaki-summer': { alias: 'frocache:avatar-misaki-summer', name: 'みさき' },
  'avatar-misaki-winter': { alias: 'frocache:avatar-misaki-winter', name: 'みさき' },
  'avatar-yuko-summer': { alias: 'frocache:avatar-yuko-summer', name: 'ゆうこ' },
  'avatar-yuko-winter': { alias: 'frocache:avatar-yuko-winter', name: 'ゆうこ' },
} as const;

export type AvatarId = keyof typeof demoAssets;
export const defaultAvatar: AvatarId = 'avatar-kohaku-summer';

export function isAvatarId(value: string): value is AvatarId {
  return Object.hasOwn(demoAssets, value);
}

export const avatarIds = Object.keys(demoAssets).filter(isAvatarId);

export function assetPath(id: AvatarId): string {
  return `assets/generated/${id}.glb`;
}
