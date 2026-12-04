type Entry = { time: string; event: string; detail?: string };

const key = 'frocache.diagnostics';
const limit = 48;
let entries: Entry[] = [];
let pending: ReturnType<typeof setTimeout> | undefined;

function readHistory() {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(data)) entries = data.slice(-limit);
  } catch {
    entries = [];
  }
}

function persist() {
  clearTimeout(pending);
  pending = undefined;
  try {
    localStorage.setItem(key, JSON.stringify(entries));
  } catch {
    // An in-memory log is still available when storage has been denied.
  }
}

export function record(event: string, detail?: string) {
  entries = [
    ...entries.slice(-(limit - 1)),
    {
      time: new Date().toISOString(),
      event,
      detail: detail?.replace(/https?:\/\/[^\s)]+/gu, '[URL]').slice(0, 320),
    },
  ];
  if (pending === undefined) pending = setTimeout(persist, 1000);
}

export function startDiagnostics(mode: string) {
  readHistory();
  record('page.open', mode);
  window.addEventListener('error', (event) => {
    if (event.message) record('error', event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    record('rejection', reason instanceof Error ? reason.message : String(reason));
  });
  for (const name of [
    'webglcontextlost',
    'webglcontextrestored',
    'webglcontextcreationerror',
  ] as const) {
    window.addEventListener(
      name,
      (event) => {
        if (event.target instanceof HTMLCanvasElement && event.target.dataset.retiring !== 'true') {
          const canvas = event.target;
          record(name, `${canvas.dataset.surface ?? 'canvas'} ${canvas.width}×${canvas.height}`);
        }
      },
      true,
    );
  }
  window.addEventListener('pagehide', () => {
    record('page.hide');
    persist();
  });
}

export function diagnosticBytes() {
  try {
    return new TextEncoder().encode(localStorage.getItem(key) ?? '').byteLength;
  } catch {
    return null;
  }
}
