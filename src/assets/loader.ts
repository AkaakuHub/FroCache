import { readArtifactResponseBinary } from 'unified-asset-loader/application/readArtifactResponseBinary';
import type { ContentAddressedArtifactReference } from 'unified-asset-loader/domain/contentAddressedArtifact';
import type { ContentArtifactLoadProgress } from 'unified-asset-loader/domain/contentArtifactLoadProgress';
import type { Avatar } from '../stage/decodeAvatar';
import { type AvatarId, demoAssets } from './catalog';
import { parseReference } from './manifest';

export function prepareBrowserLoader() {
  return import('unified-asset-loader/browser');
}

function requireBinary(binary: Uint8Array | null): ArrayBuffer {
  if (binary === null) throw new Error('アセットのバイナリがありません');
  const buffer = binary.buffer;
  return buffer instanceof ArrayBuffer &&
    binary.byteOffset === 0 &&
    binary.byteLength === buffer.byteLength
    ? buffer
    : new Uint8Array(binary).buffer;
}

export async function loadAvatar(
  id: AvatarId,
  reference: ContentAddressedArtifactReference,
  signal: AbortSignal,
  reportProgress: (progress: ContentArtifactLoadProgress) => void,
) {
  let avatar: Promise<typeof import('../stage/decodeAvatar')> | undefined;
  const decoder = () => (avatar ??= import('../stage/decodeAvatar'));
  const url = new URL(reference.url);
  url.pathname = url.pathname.replace('/api/binary/', '/api/whole/');
  const { loadBrowserArtifact } = await prepareBrowserLoader();
  return loadBrowserArtifact<ContentAddressedArtifactReference, Avatar>({
    alias: demoAssets[id].alias,
    generationPriority: 'standard',
    materialization: 'binary',
    metadataPolicy: 'cache-first',
    cacheValidation: { kind: 'expected-reference', reference },
    responseBody: { kind: 'artifact', size: reference.size },
    signal,
    fetch: (active) => fetch(url, { signal: active, cache: 'no-store', priority: 'low' }),
    decode(response, report) {
      void decoder().catch(() => {});
      return readArtifactResponseBinary(response, reference.size, report);
    },
    parseMetadata: (value) => (value instanceof Uint8Array ? reference : parseReference(value)),
    initialBinary: (value) => (value instanceof Uint8Array ? { binary: value, reference } : null),
    cacheMetadata: (metadata) => metadata,
    reference: (metadata) => metadata,
    async validate(metadata, binary) {
      const buffer = requireBinary(binary);
      const hash = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)),
        (byte) => byte.toString(16).padStart(2, '0'),
      ).join('');
      if (buffer.byteLength !== metadata.size || hash !== metadata.sha256) {
        throw new Error('SHA-256またはバイト数が一致しません');
      }
    },
    async assemble(_metadata, binary) {
      const { decodeAvatar } = await decoder();
      return decodeAvatar(requireBinary(binary));
    },
    reportProgress,
    reportCacheWriteFailure: (message) => {
      if (!signal.aborted) console.error(message);
    },
  });
}
