import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { arch, cpus, release } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox } from 'playwright-core';
import { build } from 'vite';
import type {} from './window';

const [browserName, output, roundsText = '7'] = process.argv.slice(2);
const rounds = Number(roundsText);
if (
  (browserName !== 'chromium' && browserName !== 'firefox') ||
  !output ||
  !Number.isSafeInteger(rounds) ||
  rounds < 1
) {
  throw new Error(
    'Usage: bun scripts/storage-io/run.ts chromium|firefox path/to/results.json [rounds]',
  );
}

const outputPath = resolve(output);
await mkdir(dirname(outputPath), { recursive: true });
const scratch = await mkdtemp(join(dirname(outputPath), '.storage-io-'));
const dist = join(scratch, 'dist');
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};
try {
  await build({
    root: dirname(fileURLToPath(import.meta.url)),
    configFile: false,
    build: { outDir: dist, emptyOutDir: true },
    logLevel: 'warn',
  });
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      const pathname = new URL(request.url).pathname;
      const file =
        pathname === '/' ? join(dist, 'index.html') : join(dist, 'assets', basename(pathname));
      return new Response(Bun.file(file), { headers });
    },
  });
  try {
    const browserType = browserName === 'chromium' ? chromium : firefox;
    const context = await browserType.launchPersistentContext(join(scratch, 'profile'), {
      headless: true,
    });
    try {
      const page = context.pages()[0] ?? (await context.newPage());
      page.on('console', (message) => {
        if (message.type() === 'error') console.error(message.text());
      });
      await page.goto(server.url.href);
      await page.waitForFunction(() => typeof window.measureStorage === 'function');
      const browser = await page.evaluate(() => navigator.userAgent);
      const rows = await page.evaluate((times) => window.measureStorage(times), rounds);
      await Bun.write(
        outputPath,
        `${JSON.stringify(
          {
            date: new Date().toISOString(),
            browserName,
            browser,
            os: release(),
            arch: arch(),
            cpu: cpus()[0]?.model,
            rounds,
            rows,
          },
          null,
          2,
        )}\n`,
      );
      console.log(`${browserName}: ${rows.length} observations → ${outputPath}`);
    } finally {
      await context.close();
    }
  } finally {
    server.stop(true);
  }
} finally {
  await rm(scratch, { recursive: true, force: true });
}
