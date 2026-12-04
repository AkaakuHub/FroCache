import { readdir, readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { defineConfig } from 'vite';
import { isolationHeaders } from './server/headers.ts';

const brotli = promisify(brotliCompress);
const deflate = promisify(gzip);

export default defineConfig({
  plugins: [
    {
      name: 'demo-pages',
      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          request.url = request.url?.replace(/^\/unity\/?(?=\?|$)/u, '/unity-view.html');
          next();
        });
      },
    },
    {
      name: 'precompress-demo-assets',
      apply: 'build',
      async closeBundle() {
        const directory = 'dist/assets';
        await Promise.all(
          (await readdir(directory))
            .filter((name) => /\.(?:js|css)$/u.test(name))
            .map(async (name) => {
              const path = `${directory}/${name}`;
              const source = await readFile(path);
              const [br, gz] = await Promise.all([
                brotli(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }),
                deflate(source),
              ]);
              await Promise.all([writeFile(`${path}.br`, br), writeFile(`${path}.gz`, gz)]);
            }),
        );
      },
    },
  ],
  optimizeDeps: { exclude: ['unified-asset-loader/browser', '@akaakuhub/unity-asset-core'] },
  server: {
    headers: isolationHeaders,
    proxy: { '/api': 'http://127.0.0.1:4100' },
  },
  build: {
    rollupOptions: {
      input: { home: 'index.html', unity: 'unity-view.html' },
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'three', test: /node_modules\/three\/(?:src|build)\//u, priority: 30 },
            {
              name: 'gltf-loader',
              test: /node_modules\/three\/examples\/jsm\/loaders\//u,
              priority: 20,
            },
            {
              name: 'avatar-controls',
              test: /node_modules\/three\/examples\/jsm\/controls\//u,
              priority: 20,
            },
          ],
        },
      },
    },
  },
});
