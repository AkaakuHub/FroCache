import type { UnityAssetPlatform } from './bundle';

type Device = {
  uaDataPlatform?: string;
  userAgent: string;
  legacyPlatform: string;
  maxTouchPoints: number;
};

export function resolveUnityAssetDevice(device: Device): UnityAssetPlatform | null {
  const platform = device.uaDataPlatform?.toLowerCase();
  if (platform === 'android' || platform === 'ios') return platform;
  if (/android/i.test(device.userAgent)) return 'android';
  if (/iphone|ipad|ipod/i.test(device.userAgent)) return 'ios';
  if (device.legacyPlatform === 'MacIntel' && device.maxTouchPoints > 1) return 'ios';
  return null;
}

let selectedPlatform: UnityAssetPlatform | undefined;

export function detectUnityAssetPlatform(): UnityAssetPlatform {
  if (selectedPlatform) return selectedPlatform;
  const browser: Navigator & { userAgentData?: { platform: string } } = navigator;
  const device = resolveUnityAssetDevice({
    uaDataPlatform: browser.userAgentData?.platform,
    userAgent: browser.userAgent,
    legacyPlatform: browser.platform,
    maxTouchPoints: browser.maxTouchPoints,
  });
  if (device) {
    selectedPlatform = device;
    return device;
  }
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) throw new Error('Unity変換版にはWebGL2が必要です。');
  const astc = gl.getExtension('WEBGL_compressed_texture_astc');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  selectedPlatform = astc ? 'ios' : 'android';
  return selectedPlatform;
}
