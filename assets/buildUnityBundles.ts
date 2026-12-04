import { cp, mkdir, rm } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { unityBundleAvatar } from '../server/webAvatar';
import { assetPath, avatarIds } from '../src/assets/catalog';
import { avatarBundleName, unityAssetPlatforms } from '../src/unityAssets/bundle';

const editor = Bun.env.UNITY_EDITOR;
if (!editor || !isAbsolute(editor)) throw new Error('Set UNITY_EDITOR to the absolute Unity path.');

const input = 'unity/Assets/FroCache/BundleInputs';
const unityTargets = { android: 'Android', ios: 'iOS' } as const;

await mkdir(input);
try {
  for (const id of avatarIds) {
    const directory = `${input}/${id}`;
    const { bytes, textures } = unityBundleAvatar(await Bun.file(assetPath(id)).arrayBuffer());
    await mkdir(directory);
    await Bun.write(`${directory}/${id}.bytes`, bytes);
    for (const name of textures) await cp(`assets/generated/tga/${name}`, `${directory}/${name}`);
  }

  for (const platform of unityAssetPlatforms) {
    const target = unityTargets[platform];
    const build = Bun.spawn(
      [
        editor,
        '-batchmode',
        '-nographics',
        '-quit',
        '-projectPath',
        `${process.cwd()}/unity`,
        '-buildTarget',
        target,
        '-executeMethod',
        'FroCache.ComparisonBundles.Build',
        '-logFile',
        '-',
      ],
      { stdout: 'inherit', stderr: 'inherit' },
    );
    if ((await build.exited) !== 0) throw new Error(`Unity ${target} bundle build failed`);
  }

  for (const platform of unityAssetPlatforms) {
    for (const id of avatarIds) {
      const file = avatarBundleName(platform, id);
      await cp(`unity-build/bundles/${platform}/${file}`, `public/assets/${file}`);
    }
  }
} finally {
  await rm(input, { recursive: true, force: true });
  await rm(`${input}.meta`, { force: true });
}
