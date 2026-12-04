export function checkEnvironment(): string | null {
  if (!globalThis.isSecureContext)
    return 'この接続ではブラウザストレージを利用できません。HTTPSまたはlocalhostで開いてください。';
  const locks = navigator.locks;
  const lockIssue =
    'この環境ではWeb Locksを利用できません。UALのキャッシュ操作にはWeb Locksが必要です。';
  if (typeof locks?.request !== 'function') return lockIssue;
  if (!globalThis.crossOriginIsolated)
    return 'このページはクロスオリジン分離されていません。COOPとCOEPを付けた配信元で直接開いてください。';
  if (typeof Worker !== 'function' || typeof indexedDB === 'undefined' || !crypto.subtle)
    return 'この環境ではWorker、IndexedDB、SHA-256を利用できる必要があります。';
  if (typeof navigator.storage?.getDirectory !== 'function')
    return 'この環境ではOPFSを利用できません。';
  return null;
}
