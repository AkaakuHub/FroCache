import { cp, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { assetPath, avatarIds } from '../src/assets/catalog';

const output = 'assets/generated';
const downloads = 'https://unity3d.jp/unity-chan_contents/download.php';

async function download(path: string, url: string, sha256: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unity-chan download failed: HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  if (Bun.CryptoHasher.hash('sha256', bytes, 'hex') !== sha256)
    throw new Error(`Unexpected SHA-256 for ${path}`);
  await Bun.write(path, bytes);
}

await mkdir(output, { recursive: true });
await mkdir('public/assets', { recursive: true });
const staging = await mkdtemp(`${output}/export-`);
const model = `${staging}/SDKohakuchanz-1.1.0.unitypackage`;
const shader = `${staging}/UTS2-2.0.9.unitypackage`;
const license = 'unity-chan-license-3.0.zip';
try {
  await Promise.all([
    download(
      `${staging}/${license}`,
      `${downloads}?id=UnityChanLicenseDoc&v=3.0`,
      '661d4d03d4963906310e157c738832d16fb8bde5b91275749a80ab218f97a29c',
    ),
    download(
      model,
      `${downloads}?id=SDKohakuchanz&v=1.1.0`,
      '0d9028554f0cbc95a9b6e42ebc915895c595b19061863d9f9d0aebbc642c7ad4',
    ),
    download(
      shader,
      `${downloads}?id=UTS2_0&v=2.0.9`,
      'b93edaf800af17e5ce6dd430224df0aaf57a66026ed63f8a7b8ff53d9b79335f',
    ),
  ]);
  const exporter = Bun.spawn(
    [
      'blender',
      '--background',
      '--threads',
      '2',
      '--python-exit-code',
      '1',
      '--python',
      'assets/export_unity_chan.py',
      '--',
      model,
      shader,
      staging,
    ],
    { stdout: 'inherit', stderr: 'inherit' },
  );
  if ((await exporter.exited) !== 0) throw new Error('Unity-chan glTF export failed');
  for (const id of avatarIds) await rename(`${staging}/${id}.glb`, assetPath(id));
  await rename(`${staging}/${license}`, `public/assets/${license}`);
  await cp(`${staging}/tga`, `${output}/tga`, { recursive: true });
  await cp(`${staging}/UTS2`, 'unity/Assets/FroCache/Resources/UTS2', { recursive: true });
} finally {
  await rm(staging, { recursive: true, force: true });
}

for (const id of avatarIds) {
  console.log(`${id}: ${Bun.file(assetPath(id)).size.toLocaleString()} B`);
}
