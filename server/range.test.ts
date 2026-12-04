import { describe, expect, test } from 'bun:test';
import { parseRange } from './range';

describe('parseRange', () => {
  const size = 11;

  test('reads just the requested chunk', () => {
    expect(parseRange('bytes=4-7', size)).toEqual({ start: 4, end: 7 });
  });

  test('bounds the final chunk to the asset length', () => {
    expect(parseRange('bytes=8-15', size)).toEqual({ start: 8, end: 10 });
    expect(parseRange('bytes=8-', size)).toEqual({ start: 8, end: 10 });
  });

  test('reads a suffix and caps it to the asset length', () => {
    expect(parseRange('bytes=-3', size)).toEqual({ start: 8, end: 10 });
    expect(parseRange('bytes=-20', size)).toEqual({ start: 0, end: 10 });
  });

  test('rejects invalid, empty and unsatisfiable ranges', () => {
    for (const header of [
      'bytes=11-',
      'bytes=4-2',
      'bytes=-0',
      'bytes=-',
      'bytes=0-2,4-5',
      'bytes=9007199254740993-',
    ]) {
      expect(parseRange(header, size)).toBeNull();
    }
  });
});
