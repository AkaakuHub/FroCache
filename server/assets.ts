import { brotliCompressSync, constants } from 'node:zlib';
import { type AvatarId, assetPath, avatarIds } from '../src/assets/catalog';
import { acceptsEncoding } from './encoding';
import { isolationHeaders } from './headers';
import { parseRange } from './range';
import { webAvatar } from './webAvatar';

export async function createAssetHandler() {
  const assets = new Map(
    await Promise.all(
      avatarIds.map(async (id) => {
        const file = Bun.file(assetPath(id));
        if (!(await file.exists())) throw new Error('bun run assets を先に実行してください');
        const hasher = new Bun.CryptoHasher('sha256');
        for await (const chunk of file.stream()) hasher.update(chunk);
        const avatar = webAvatar(await file.arrayBuffer());
        const toon = {
          file: new Blob([avatar]),
          sha256: Bun.CryptoHasher.hash('sha256', avatar, 'hex'),
          size: avatar.byteLength,
          gzip: Bun.gzipSync(avatar),
          br: brotliCompressSync(avatar, { params: { [constants.BROTLI_PARAM_QUALITY]: 10 } }),
        };
        return [id, { file, sha256: hasher.digest('hex'), size: file.size, toon }] as const;
      }),
    ),
  );

  return async (
    request: Request,
    id: AvatarId,
    delivery: 'manifest' | 'binary' | 'whole',
  ): Promise<Response> => {
    const url = new URL(request.url);
    const profile = url.searchParams.get('profile') === 'toon';
    const original = assets.get(id);
    const asset = profile ? original?.toon : original;
    if (!asset) return new Response(null, { status: 404 });
    const { file, sha256, size } = asset;
    const headers = new Headers({ ...isolationHeaders, 'Cache-Control': 'no-store' });
    if (delivery === 'manifest') {
      return Response.json(
        { sha256, size, url: `/api/binary/${id}/${sha256}${profile ? '?profile=toon' : ''}` },
        { headers },
      );
    }
    if (!url.pathname.endsWith(`/${sha256}`)) {
      return new Response(null, { status: 404, headers });
    }

    const etag = `"${sha256}"`;
    headers.set('ETag', etag);
    headers.set('Content-Type', 'model/gltf-binary');
    const rangeHeader = request.headers.get('Range');
    if (delivery === 'whole') {
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      if (profile && original?.toon) {
        headers.set('Vary', 'Accept-Encoding');
        const encoding = (['br', 'gzip'] as const).find((name) => acceptsEncoding(request, name));
        if (encoding) {
          const binary = original.toon[encoding];
          headers.set('Content-Encoding', encoding);
          headers.set('Content-Length', String(binary.byteLength));
          headers.set('ETag', `"${sha256}-${encoding}"`);
          return new Response(request.method === 'HEAD' ? null : binary, { headers });
        }
      }
      headers.set('Content-Length', String(size));
      if (request.method === 'HEAD') return new Response(null, { headers });
      return new Response(rangeHeader === null ? file : file.stream(), { headers });
    }
    headers.set('Accept-Ranges', 'bytes');
    const ifRange = request.headers.get('If-Range');
    if (
      request.method === 'HEAD' ||
      rangeHeader === null ||
      (ifRange !== null && ifRange !== etag)
    ) {
      headers.set('Content-Length', String(size));
      return new Response(request.method === 'HEAD' ? null : file.stream(), { headers });
    }

    const range = parseRange(rangeHeader, size);
    if (range === null) {
      headers.set('Content-Range', `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }

    headers.set('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
    headers.set('Content-Length', String(range.end - range.start + 1));
    return new Response(file.slice(range.start, range.end + 1), { status: 206, headers });
  };
}
