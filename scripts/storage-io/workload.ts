export type Bytes = Uint8Array<ArrayBuffer>;
export type Method = 'OPFS' | 'SQLite WASM' | 'IndexedDB' | 'localStorage';
export type Case = 'small' | 'bulk' | 'offset';
export type Sample = { write: number; read: number } | { unavailable: string };
export const methods: Method[] = ['OPFS', 'SQLite WASM', 'IndexedDB', 'localStorage'];
export const cases: Case[] = ['small', 'bulk', 'offset'];
export const block = 4096;
export const count = 128;
export const capacity = 16 * 1024 * 1024;
export const blocks = capacity / block;
export const sequence = Array.from({ length: count }, (_, index) => (index * 73 + 19) % count);
export const positions = sequence.map((index) => (index * 233 + 31) % blocks);
export const bytes = crypto.getRandomValues(new Uint8Array(65536));
export const payload = new Uint8Array(capacity);
for (let offset = 0; offset < capacity; offset += 65536) {
  payload.set(crypto.getRandomValues(new Uint8Array(65536)), offset);
}
export const initial = (index: number) => payload.subarray(index * block, (index + 1) * block);
export const updated = (index: number) =>
  bytes.subarray((index % 16) * block, ((index % 16) + 1) * block);

export function verify(actual: Bytes, expected: Bytes) {
  if (
    actual.length !== expected.length ||
    !actual.every((byte, index) => byte === expected[index])
  ) {
    throw new Error('バイト検証に失敗しました');
  }
}
