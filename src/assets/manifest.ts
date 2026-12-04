import { isBrowserArtifactReference } from 'unified-asset-loader/domain/browserArtifactReference';
import type { ContentAddressedArtifactReference } from 'unified-asset-loader/domain/contentAddressedArtifact';
import type { AvatarId } from './catalog';

export async function readManifest(id: AvatarId, signal: AbortSignal) {
  const response = await fetch(`/api/manifest/${id}?profile=toon`, { signal });
  if (!response.ok)
    throw new Error(`マニフェストを取得できませんでした（HTTP ${response.status}）`);
  return parseReference(await response.json());
}

export function parseReference(value: unknown): ContentAddressedArtifactReference {
  if (!isBrowserArtifactReference(value) || value.url === null) {
    throw new Error('マニフェストの形式が正しくありません');
  }
  const url = new URL(value.url, location.origin);
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/binary/')) {
    throw new Error('アセットURLが正しくありません');
  }
  return { size: value.size, sha256: value.sha256, url: url.href };
}
