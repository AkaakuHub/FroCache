import { isAvatarId } from '../src/assets/catalog';
import { createAssetHandler } from './assets';
import { acceptsEncoding } from './encoding';
import { isolationHeaders } from './headers';

const unityBuildDirectory = Bun.env.FROCACHE_UNITY_BUILD_DIR ?? 'unity-build/sd-kohaku';
const serveAsset = await createAssetHandler();

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(Bun.env.PORT ?? 4100),
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const { pathname } = new URL(request.url);
    const [, api, kind, id, hash, trailing] = pathname.split('/');
    if (api === 'api' && id && isAvatarId(id) && !trailing) {
      if (kind === 'manifest' && hash === undefined && request.method === 'GET') {
        return serveAsset(request, id, 'manifest');
      }
      if ((kind === 'binary' || kind === 'whole') && hash) return serveAsset(request, id, kind);
    }

    if (pathname === '/unity' || pathname === '/unity-assets') {
      return new Response(null, {
        status: 308,
        headers: { ...isolationHeaders, Location: `${pathname}/` },
      });
    }
    let staticPath: string | undefined;
    if (pathname === '/favicon.png' || pathname === '/frocache-share.png') {
      staticPath = `dist${pathname}`;
    } else if (
      pathname === '/' ||
      pathname === '/unity/' ||
      pathname === '/unity-assets/' ||
      /^\/assets\/[\w.-]+$/u.test(pathname)
    ) {
      staticPath =
        pathname === '/' || pathname === '/unity-assets/'
          ? 'dist/index.html'
          : pathname === '/unity/'
            ? 'dist/unity-view.html'
            : `dist${pathname}`;
    } else if (/^\/unity\/Build\/[\w.-]+$/u.test(pathname)) {
      staticPath = `${unityBuildDirectory}${pathname.slice(6)}`;
    }
    if (staticPath) {
      const file = Bun.file(staticPath);
      if (await file.exists()) {
        const compressible = /\.(?:js|css|wasm|data)$/u.test(staticPath);
        const sidecars: Record<string, boolean> | undefined = compressible
          ? {
              br: await Bun.file(`${staticPath}.br`).exists(),
              gz: await Bun.file(`${staticPath}.gz`).exists(),
            }
          : undefined;
        const compressed = [
          ['br', 'br'],
          ['gzip', 'gz'],
        ].find(([encoding, suffix]) => acceptsEncoding(request, encoding) && sidecars?.[suffix]);
        const body = compressed ? Bun.file(`${staticPath}.${compressed[1]}`) : file;
        return new Response(request.method === 'HEAD' ? null : body, {
          headers: {
            ...isolationHeaders,
            'Cache-Control':
              pathname.startsWith('/assets/') && !pathname.endsWith('.bundle')
                ? 'public, max-age=31536000, immutable'
                : 'no-store',
            'Content-Type': file.type,
            'Content-Length': String(body.size),
            ...(compressible ? { Vary: 'Accept-Encoding' } : {}),
            ...(compressed ? { 'Content-Encoding': compressed[0] } : {}),
          },
        });
      }
    }
    return new Response('Not found', { status: 404, headers: isolationHeaders });
  },
});

console.log(`FroCache: ${server.url}`);
