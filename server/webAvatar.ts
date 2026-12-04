type View = { buffer: number; byteOffset?: number; byteLength: number };
type Image = { bufferView?: number; name: string; uri?: string };
type Texture = { source: number };
type Material = {
  normalTexture?: { index: number };
  pbrMetallicRoughness: { baseColorTexture: { index: number } };
};
type Avatar = {
  bufferViews: View[];
  images: Image[];
  textures: Texture[];
  materials: Material[];
  buffers: [{ byteLength: number }];
};

export function webAvatar(source: ArrayBuffer) {
  return prepareAvatar(source, false).bytes;
}

export function unityBundleAvatar(source: ArrayBuffer) {
  return prepareAvatar(source, true);
}

function prepareAvatar(source: ArrayBuffer, externalTextures: boolean) {
  const original = new DataView(source);
  const jsonSize = original.getUint32(12, true);
  const binaryStart = 28 + jsonSize;
  if (
    original.getUint32(0, true) !== 0x46546c67 ||
    original.getUint32(24 + jsonSize, true) !== 0x004e4942
  )
    throw new Error('Expected an exported GLB');
  const avatar: Avatar = JSON.parse(new TextDecoder().decode(new Uint8Array(source, 20, jsonSize)));
  const retained = [
    ...new Set(
      avatar.materials.map((material) => material.pbrMetallicRoughness.baseColorTexture.index),
    ),
  ];
  const imageStart = avatar.bufferViews.length - avatar.images.length;
  if (avatar.images.some((image, index) => image.bufferView !== imageStart + index))
    throw new Error(
      'Expected the exporter to append avatar images after the mesh and animation data',
    );
  const prefixSize = avatar.bufferViews[imageStart].byteOffset ?? 0;
  const parts = [new Uint8Array(source, binaryStart, prefixSize)];
  let size = prefixSize;
  const views = avatar.bufferViews.slice(0, imageStart);
  const textures = new Set<string>();
  avatar.images = retained.map((index) => {
    const image = avatar.images[avatar.textures[index].source];
    if (externalTextures) {
      if (typeof image.name !== 'string' || !/^[\w-]+$/u.test(image.name))
        throw new Error('Invalid Unity texture name');
      const uri = `${image.name}.tga`;
      textures.add(uri);
      return { name: image.name, uri };
    }
    if (image.bufferView === undefined) throw new Error('Expected an embedded avatar image');
    const view = avatar.bufferViews[image.bufferView];
    const bytes = new Uint8Array(source, binaryStart + (view.byteOffset ?? 0), view.byteLength);
    views.push({ ...view, byteOffset: size });
    parts.push(bytes);
    const padding = (4 - (bytes.length % 4)) % 4;
    if (padding) parts.push(new Uint8Array(padding));
    size += bytes.length + padding;
    return { ...image, bufferView: views.length - 1 };
  });
  avatar.bufferViews = views;
  avatar.textures = retained.map((index, source) => ({ ...avatar.textures[index], source }));
  for (const material of avatar.materials) {
    delete material.normalTexture;
    const color = material.pbrMetallicRoughness.baseColorTexture;
    color.index = retained.indexOf(color.index);
  }
  avatar.buffers[0].byteLength = size;
  const raw = new TextEncoder().encode(JSON.stringify(avatar));
  const padded = (raw.length + 3) & ~3;
  const result = new Uint8Array(28 + padded + size);
  result.set(new Uint8Array(source, 0, 12));
  const header = new DataView(result.buffer);
  header.setUint32(8, result.length, true);
  header.setUint32(12, padded, true);
  header.setUint32(16, 0x4e4f534a, true);
  result.fill(32, 20, 20 + padded);
  result.set(raw, 20);
  header.setUint32(20 + padded, size, true);
  header.setUint32(24 + padded, 0x004e4942, true);
  let offset = 28 + padded;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return { bytes: result, textures: [...textures] };
}
