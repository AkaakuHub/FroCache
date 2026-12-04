import { decodeUnityRuntimeObjectGraph } from '@akaakuhub/unity-asset-core';

export async function decodeAvatarBundle(id: string, bytes: ArrayBuffer) {
  const { textAssets, textures } = await decodeUnityRuntimeObjectGraph(
    [{ name: id, bytes: new Uint8Array(bytes) }],
    { serializedClassIds: [], includeTextAssets: true, includeTextures: true },
  );
  const glb = textAssets.find((asset) => asset.name === id)?.bytes;
  if (!glb?.byteLength) throw new Error('AssetBundleにアバターのGLBがありません。');
  return { glb, textures };
}
