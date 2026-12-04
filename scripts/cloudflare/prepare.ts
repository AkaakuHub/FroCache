import { mkdir } from 'node:fs/promises';
import { brotliCompressSync, constants } from 'node:zlib';
import { createAssetHandler } from '../../server/assets';
import { avatarIds } from '../../src/assets/catalog';
import { avatarBundleName, unityAssetPlatforms } from '../../src/unityAssets/bundle';
import { assetPrefix, type BinaryAsset, type Deployment, pieceSize } from './manifest';

const base = 'https://frocache.invalid';
const target = `dist${assetPrefix}`;
for (const platform of unityAssetPlatforms) {
  for (const id of avatarIds) {
    const bundle = Bun.file(`dist/assets/${avatarBundleName(platform, id)}`);
    if (!(await bundle.exists()))
      throw new Error(`先に bun run assets:bundles を実行してください: ${bundle.name}`);
  }
}
const serveAsset = await createAssetHandler();
await mkdir(target, { recursive: true });
const manifest: Deployment = { binaries: {}, manifests: {}, unity: {} };

async function stagePieces(path: string, blob: Blob) {
  await Promise.all(
    Array.from({ length: Math.ceil(blob.size / pieceSize) }, (_, index) =>
      Bun.write(`dist${path}-${index}.raw`, blob.slice(index * pieceSize, (index + 1) * pieceSize)),
    ),
  );
  return { path, size: blob.size };
}

async function stageBinary(path: string, response: Response, sha256: string): Promise<BinaryAsset> {
  if (!response.ok) throw new Error(`アセットを取得できません: ${path}`);
  const type = response.headers.get('Content-Type') ?? 'application/octet-stream';
  const pieces = await stagePieces(`${assetPrefix}/${sha256}`, await response.blob());
  return { ...pieces, type, sha256 };
}

for (const id of avatarIds) {
  for (const profile of ['', '?profile=toon']) {
    const pathname = `/api/manifest/${id}${profile}`;
    const meta = await serveAsset(new Request(base + pathname), id, 'manifest');
    const reference: { url: string; sha256: string } = await meta.clone().json();
    const binary = await stageBinary(
      reference.url,
      await serveAsset(new Request(base + reference.url), id, 'binary'),
      reference.sha256,
    );
    const whole = reference.url.replace('/binary/', '/whole/');
    if (profile) {
      binary.encoded = {};
      for (const encoding of ['br', 'gzip'] as const) {
        const response = await serveAsset(
          new Request(base + whole, { headers: { 'Accept-Encoding': encoding } }),
          id,
          'whole',
        );
        if (response.headers.get('Content-Encoding') !== encoding)
          throw new Error(`Content-Encodingが一致しません: ${whole}`);
        const path = `${binary.path}.${encoding}`;
        const size = await Bun.write(`dist${path}`, response);
        binary.encoded[encoding] = { path, size };
      }
    }
    const file = `${binary.path}.json`;
    await Bun.write(`dist${file}`, meta);
    manifest.manifests[pathname] = file;
    manifest.binaries[reference.url] = binary;
    manifest.binaries[whole] = binary;
  }
}

const unityDir = Bun.env.FROCACHE_UNITY_BUILD_DIR ?? 'unity-build/sd-kohaku';
const unityTypes = {
  'loader.js': 'application/javascript',
  'framework.js': 'application/javascript',
  wasm: 'application/wasm',
  data: 'application/octet-stream',
};
for (const [name, type] of Object.entries(unityTypes)) {
  const file = Bun.file(`${unityDir}/Build/sd-kohaku.${name}`);
  if (!(await file.exists())) throw new Error(`Unity WebGLのビルドがありません: ${file.name}`);
  const source = await file.arrayBuffer();
  const prefix = `${assetPrefix}/sd-kohaku.${name}`;
  const unity: Deployment['unity'][string] = {
    type,
    gzip: await stagePieces(`${prefix}.gz`, new Blob([Bun.gzipSync(source)])),
  };
  if (name === 'wasm') {
    const br = brotliCompressSync(new Uint8Array(source), {
      params: { [constants.BROTLI_PARAM_QUALITY]: 6 },
    });
    unity.br = await stagePieces(`${prefix}.br`, new Blob([br]));
  }
  manifest.unity[`/unity/Build/sd-kohaku.${name}`] = unity;
}
await Bun.write(`${target}/index.json`, JSON.stringify(manifest));
