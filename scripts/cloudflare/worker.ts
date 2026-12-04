import { acceptsEncoding } from '../../server/encoding';
import { isolationHeaders } from '../../server/headers';
import { parseRange } from '../../server/range';
import { assetPrefix, type BinaryAsset, type Deployment, pieceSize } from './manifest';

type Env = { ASSETS: { fetch(request: Request): Promise<Response> } };
type EncodedResponseInit = ResponseInit & { encodeBody: 'manual' };
declare const FixedLengthStream: new (length: number) => TransformStream<Uint8Array, Uint8Array>;

const assetRequest = (env: Env, request: Request, path: string) =>
  env.ASSETS.fetch(new Request(new URL(path, request.url)));

function isolated(headers?: HeadersInit) {
  const next = new Headers(headers);
  for (const [name, value] of Object.entries(isolationHeaders)) next.set(name, value);
  return next;
}

function readPieces(env: Env, request: Request, path: string, start: number, end: number) {
  let offset = start;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const index = Math.floor(offset / pieceSize);
      const response = await assetRequest(env, request, `${path}-${index}.raw`);
      if (!response.ok) throw new Error(`アセットの分割ファイルがありません: ${index}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const from = offset % pieceSize;
      const count = Math.min(bytes.byteLength - from, end - offset + 1);
      if (count <= 0) throw new Error('アセットの分割ファイルが短すぎます');
      controller.enqueue(bytes.subarray(from, from + count));
      offset += count;
      if (offset > end) controller.close();
    },
  });
}

async function serveBinary(env: Env, request: Request, pathname: string, asset: BinaryAsset) {
  const isWhole = pathname.startsWith('/api/whole/');
  const etag = `"${asset.sha256}"`;
  const head = request.method === 'HEAD';
  const headers = isolated({
    'Cache-Control': isWhole ? 'public, max-age=31536000, immutable' : 'no-store',
    'Content-Type': asset.type,
    ETag: etag,
  });
  if (isWhole && asset.encoded) {
    headers.set('Vary', 'Accept-Encoding');
    const encoding = (['br', 'gzip'] as const).find((name) => acceptsEncoding(request, name));
    const encoded = encoding && asset.encoded[encoding];
    if (encoding && encoded) {
      headers.set('ETag', `"${asset.sha256}-${encoding}"`);
      headers.set('Content-Encoding', encoding);
      headers.set('Content-Length', String(encoded.size));
      const init: EncodedResponseInit = { headers, encodeBody: 'manual' };
      return new Response(
        head ? null : (await assetRequest(env, request, encoded.path)).body,
        init,
      );
    }
  }
  const requested = request.headers.get('Range');
  const ifRange = request.headers.get('If-Range');
  let start = 0;
  let end = asset.size - 1;
  let status = 200;
  if (!isWhole) {
    headers.set('Accept-Ranges', 'bytes');
    if (requested && (ifRange === null || ifRange === etag)) {
      const range = parseRange(requested, asset.size);
      if (!range) {
        headers.set('Content-Range', `bytes */${asset.size}`);
        return new Response(null, { status: 416, headers });
      }
      ({ start, end } = range);
      status = 206;
      headers.set('Content-Range', `bytes ${start}-${end}/${asset.size}`);
    }
  }
  const length = end - start + 1;
  headers.set('Content-Length', String(length));
  if (head) return new Response(null, { status, headers });
  return new Response(fixedBody(env, request, asset.path, start, end), { status, headers });
}

function fixedBody(env: Env, request: Request, path: string, start: number, end: number) {
  const stream = new FixedLengthStream(end - start + 1);
  void readPieces(env, request, path, start, end)
    .pipeTo(stream.writable)
    .catch((error: unknown) => {
      console.error('アセットの配信が中断されました', error);
    });
  return stream.readable;
}

let deployment: Deployment | undefined;
async function loadDeployment(env: Env, request: Request): Promise<Deployment> {
  if (deployment) return deployment;
  const response = await assetRequest(env, request, `${assetPrefix}/index.json`);
  if (!response.ok) throw new Error('アセットのインデックスがありません');
  const index: Deployment = await response.json();
  deployment = index;
  return index;
}

export default {
  async fetch(request: Request, env: Env) {
    const { pathname, search, origin } = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: isolated({ Allow: 'GET, HEAD' }) });
    }
    if (pathname.startsWith(`${assetPrefix}/`)) return new Response(null, { status: 404 });
    if (pathname === '/unity' || pathname === '/unity-assets') {
      return Response.redirect(new URL(`${pathname}/`, origin), 308);
    }
    if (pathname.startsWith('/api/') || pathname.startsWith('/unity/Build/')) {
      const index = await loadDeployment(env, request);
      const key = search === '?profile=toon' ? pathname + search : pathname;
      const manifest = index.manifests[key];
      if (manifest) {
        const response = await assetRequest(env, request, manifest);
        return new Response(request.method === 'HEAD' ? null : response.body, {
          status: response.status,
          headers: isolated({ 'Cache-Control': 'no-store', 'Content-Type': 'application/json' }),
        });
      }
      const binary = index.binaries[key];
      if (binary) return serveBinary(env, request, pathname, binary);
      const unity = index.unity[pathname];
      if (!unity) return new Response(null, { status: 404, headers: isolated() });
      const brotli = acceptsEncoding(request, 'br') && unity.br;
      const asset = brotli || unity.gzip;
      const init: EncodedResponseInit = {
        encodeBody: 'manual',
        headers: isolated({
          'Cache-Control': 'public, max-age=3600',
          'Content-Encoding': brotli ? 'br' : 'gzip',
          'Content-Length': String(asset.size),
          'Content-Type': unity.type,
          Vary: 'Accept-Encoding',
        }),
      };
      return new Response(
        request.method === 'HEAD' ? null : fixedBody(env, request, asset.path, 0, asset.size - 1),
        init,
      );
    }
    const pages: Record<string, string> = {
      '/': '/index.html',
      '/unity/': '/unity-view.html',
      '/unity-assets/': '/index.html',
    };
    const page = pages[pathname];
    const response = await env.ASSETS.fetch(
      new Request(new URL(page ?? pathname, origin), request),
    );
    const headers = isolated(response.headers);
    if (page || pathname.endsWith('.bundle')) headers.set('Cache-Control', 'no-store');
    return new Response(response.body, { status: response.status, headers });
  },
};
