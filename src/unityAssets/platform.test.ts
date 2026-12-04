import { expect, test } from 'bun:test';
import { resolveUnityAssetDevice } from './platform';

const desktop = { userAgent: 'Macintosh', legacyPlatform: 'MacIntel', maxTouchPoints: 0 };

test('iPhone and iPad desktop mode select iOS', () => {
  expect(resolveUnityAssetDevice({ ...desktop, userAgent: 'iPhone' })).toBe('ios');
  expect(resolveUnityAssetDevice({ ...desktop, maxTouchPoints: 5 })).toBe('ios');
});

test('Android is recognized by client hints or the user agent', () => {
  expect(resolveUnityAssetDevice({ ...desktop, uaDataPlatform: 'Android' })).toBe('android');
  expect(resolveUnityAssetDevice({ ...desktop, userAgent: 'Linux; Android 16' })).toBe('android');
});

test('a desktop Mac is left to WebGL capability selection', () => {
  expect(resolveUnityAssetDevice(desktop)).toBeNull();
});
