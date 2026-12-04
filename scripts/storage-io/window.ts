import {
  type Case,
  cases,
  initial,
  type Method,
  methods,
  payload,
  type Sample,
  sequence,
  verify,
} from './workload';

type Row = { round: number; method: Method; workload: Case; sample: Sample };
declare global {
  interface Window {
    measureStorage: (rounds: number) => Promise<Row[]>;
  }
}

function measureLocal(workload: Case): Sample {
  if (workload === 'offset') return { unavailable: 'バイト位置を指定するAPIがない' };
  const indexes = workload === 'bulk' ? [0] : sequence;
  const data = workload === 'bulk' ? () => payload : initial;
  try {
    let start = performance.now();
    for (const index of indexes) localStorage.setItem(String(index), data(index).toBase64());
    const write = performance.now() - start;
    const values = [];
    start = performance.now();
    for (const index of indexes) {
      const value = localStorage.getItem(String(index));
      if (value === null) throw new Error('localStorage returned no value');
      values.push(Uint8Array.fromBase64(value));
    }
    const read = performance.now() - start;
    for (const [position, index] of indexes.entries()) verify(values[position], data(index));
    return { write, read };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError') {
      return { unavailable: error.name };
    }
    throw error;
  } finally {
    for (const index of indexes) localStorage.removeItem(String(index));
  }
}

window.measureStorage = async (rounds) => {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const rows: Row[] = [];
  try {
    for (let round = 0; round <= rounds; round++) {
      for (const workload of cases) {
        for (let index = 0; index < methods.length; index++) {
          const method = methods[(index + round) % methods.length];
          const sample =
            method === 'localStorage'
              ? measureLocal(workload)
              : await new Promise<Sample>((resolve, reject) => {
                  worker.onmessage = ({ data }: MessageEvent<Sample | { error: string }>) => {
                    if ('error' in data)
                      reject(new Error(`${method} / ${workload}: ${data.error}`));
                    else resolve(data);
                  };
                  worker.onerror = (error) => reject(new Error(error.message));
                  worker.postMessage({ method, workload });
                });
          rows.push({ round, method, workload, sample });
        }
      }
    }
    return rows;
  } finally {
    worker.terminate();
  }
};
