import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import {
  type Bytes,
  block,
  blocks,
  type Case,
  initial,
  payload,
  positions,
  sequence,
  updated,
  verify,
} from './workload';

type WorkerMethod = 'OPFS' | 'SQLite WASM' | 'IndexedDB';
type Store = {
  seed(): Promise<void>;
  put(index: number, bytes: Bytes): Promise<void> | void;
  get(index: number): Promise<Bytes> | Bytes;
};
declare const self: DedicatedWorkerGlobalScope;

const sqlitePool = async () => {
  const sqlite = await sqlite3InitModule();
  return sqlite.installOpfsSAHPoolVfs({ name: 'frocache-storage-io', initialCapacity: 3 });
};
let pool: ReturnType<typeof sqlitePool> | undefined;

async function opfs(workload: Case, measure: (store: Store) => Promise<unknown>) {
  const root = await navigator.storage.getDirectory();
  const key = crypto.randomUUID();
  const directory = await root.getDirectoryHandle(key, { create: true });
  const handle =
    workload === 'small'
      ? undefined
      : await (await directory.getFileHandle('data', { create: true })).createSyncAccessHandle();
  const access = async <T>(
    index: number,
    create: boolean,
    action: (file: FileSystemSyncAccessHandle, at: number) => T,
  ) => {
    if (handle) return action(handle, index * block);
    const file = await (
      await directory.getFileHandle(String(index), { create })
    ).createSyncAccessHandle();
    try {
      return action(file, 0);
    } finally {
      file.close();
    }
  };
  function write(file: FileSystemSyncAccessHandle, at: number, bytes: Bytes) {
    if (file.write(bytes, { at }) !== bytes.length) throw new Error('OPFS write: short write');
    file.flush();
  }
  try {
    return await measure({
      async seed() {
        if (handle) write(handle, 0, payload);
      },
      put: (index, bytes) => access(index, true, (file, at) => write(file, at, bytes)),
      get: (index) =>
        access(index, false, (file, at) => {
          const bytes = new Uint8Array(workload === 'bulk' ? payload.length : block);
          if (file.read(bytes, { at }) !== bytes.length) throw new Error('OPFS read: short read');
          return bytes;
        }),
    });
  } finally {
    handle?.close();
    await root.removeEntry(key, { recursive: true });
  }
}

function request<T>(operation: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });
}

async function idb(measure: (store: Store) => Promise<unknown>) {
  const key = crypto.randomUUID();
  const create = indexedDB.open(key, 1);
  create.onupgradeneeded = () => create.result.createObjectStore('data');
  const db = await request(create);
  function write(action: (store: IDBObjectStore) => void) {
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction('data', 'readwrite', { durability: 'strict' });
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      action(tx.objectStore('data'));
    });
  }
  try {
    return await measure({
      seed: () =>
        write((store) => {
          for (let index = 0; index < blocks; index++)
            store.put(initial(index).slice().buffer, index);
        }),
      put: (index, bytes) =>
        write((store) => {
          const buffer =
            bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
              ? bytes.buffer
              : bytes.slice().buffer;
          store.put(buffer, index);
        }),
      async get(index) {
        const result: unknown = await request(
          db.transaction('data').objectStore('data').get(index),
        );
        if (!(result instanceof ArrayBuffer)) {
          throw new Error('IndexedDB returned no bytes');
        }
        return new Uint8Array(result);
      },
    });
  } finally {
    db.close();
    await request(indexedDB.deleteDatabase(key));
  }
}

async function sqlite(measure: (store: Store) => Promise<unknown>) {
  pool ??= sqlitePool();
  const vfs = await pool;
  const key = `/${crypto.randomUUID()}.sqlite3`;
  const db = new vfs.OpfsSAHPoolDb(key);
  try {
    db.exec(
      'PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; CREATE TABLE data (id INTEGER PRIMARY KEY, value BLOB NOT NULL)',
    );
    const insert = db.prepare('INSERT OR REPLACE INTO data VALUES (?, ?)');
    const select = db.prepare('SELECT value FROM data WHERE id = ?');
    function put(index: number, bytes: Bytes) {
      insert.bind([index, bytes]).stepReset();
    }
    try {
      return await measure({
        async seed() {
          db.transaction(() => {
            for (let index = 0; index < blocks; index++) put(index, initial(index));
          });
        },
        put,
        get(index) {
          try {
            if (!select.bind(index).step()) throw new Error('SQLite returned no row');
            const bytes = select.getBlob(0);
            if (!bytes || !(bytes.buffer instanceof ArrayBuffer))
              throw new Error('SQLite returned no BLOB');
            return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          } finally {
            select.reset();
          }
        },
      });
    } finally {
      insert.finalize();
      select.finalize();
    }
  } finally {
    db.close();
    vfs.unlink(key);
  }
}

function measure(workload: Case) {
  return async (store: Store) => {
    if (workload === 'offset') await store.seed();
    const indexes = workload === 'small' ? sequence : workload === 'offset' ? positions : [0];
    const data = workload === 'bulk' ? () => payload : workload === 'small' ? initial : updated;
    let start = performance.now();
    for (const index of indexes) await store.put(index, data(index));
    const write = performance.now() - start;
    const reads: Bytes[] = [];
    start = performance.now();
    for (const index of indexes) reads.push(await store.get(index));
    const read = performance.now() - start;
    for (const [position, index] of indexes.entries()) verify(reads[position], data(index));
    if (workload === 'offset') {
      const untouched = Array.from({ length: 16 }, (_, index) => index).find(
        (index) => !positions.includes(index),
      );
      if (untouched === undefined) throw new Error('検証用の未更新位置がありません');
      verify(await store.get(untouched), initial(untouched));
    }
    return { write, read };
  };
}

self.onmessage = async ({ data }: MessageEvent<{ method: WorkerMethod; workload: Case }>) => {
  try {
    const operation = measure(data.workload);
    const result = await (data.method === 'OPFS'
      ? opfs(data.workload, operation)
      : data.method === 'IndexedDB'
        ? idb(operation)
        : sqlite(operation));
    self.postMessage(result);
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
