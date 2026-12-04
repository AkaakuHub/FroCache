declare const self: DedicatedWorkerGlobalScope;

async function verifyOpfs() {
  const root = await navigator.storage.getDirectory();
  const name = `frocache-opfs-check-${crypto.randomUUID()}`;
  const file = await root.getFileHandle(name, { create: true });
  try {
    const access = await file.createSyncAccessHandle();
    try {
      const value = new Uint8Array([42]);
      if (access.write(value, { at: 0 }) !== 1) throw new Error('書き込みに失敗しました');
      access.flush();
      const read = new Uint8Array(1);
      if (access.read(read, { at: 0 }) !== 1 || read[0] !== 42)
        throw new Error('読み出しに失敗しました');
    } finally {
      access.close();
    }
  } finally {
    await root.removeEntry(name);
  }
}

void verifyOpfs().then(
  () => self.postMessage({ available: true }),
  (error: unknown) =>
    self.postMessage({
      available: false,
      detail: error instanceof Error ? error.message : undefined,
    }),
);
