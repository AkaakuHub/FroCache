import { type AvatarId, defaultAvatar, isAvatarId } from './catalog';

const key = 'frocache:avatar';

export function initialAvatar(): AvatarId {
  try {
    const avatar = localStorage.getItem(key);
    return avatar && isAvatarId(avatar) ? avatar : defaultAvatar;
  } catch {
    return defaultAvatar;
  }
}

export function rememberAvatar(avatar: AvatarId) {
  try {
    localStorage.setItem(key, avatar);
  } catch {
    return;
  }
}
