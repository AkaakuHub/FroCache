import type { Texture } from 'three';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { batchAvatarMeshes } from './avatarBatches';
import { applyHomeMaterials } from './materials';

export type Avatar = Pick<GLTF, 'scene' | 'animations'>;

type AvatarDocument = {
  textures?: { source: number }[];
  images?: { name: string }[];
  materials?: { extras?: { uts2?: unknown }; normalTexture?: unknown }[];
  meshes?: { primitives: { targets?: unknown }[]; weights?: number[] }[];
  nodes?: { mesh?: number; weights?: number[] }[];
  animations?: { channels: { target: { node?: number; path: string } }[] }[];
};

function omitUnusedMorphTargets({ meshes, nodes, animations }: AvatarDocument) {
  const animated = new Set<number>();
  for (const animation of animations ?? []) {
    for (const { target } of animation.channels) {
      if (target.path === 'weights' && target.node !== undefined) animated.add(target.node);
    }
  }
  const retained = new Set<number>();
  for (const [index, node] of (nodes ?? []).entries()) {
    if (node.mesh !== undefined && (node.weights !== undefined || animated.has(index))) {
      retained.add(node.mesh);
    }
  }
  for (const [index, mesh] of (meshes ?? []).entries()) {
    if (retained.has(index) || mesh.weights?.some((weight) => weight !== 0)) continue;
    for (const primitive of mesh.primitives) delete primitive.targets;
    delete mesh.weights;
  }
}

function createLoader(unityTextures?: ReadonlyMap<string, Texture>) {
  return new GLTFLoader().register((parser) => {
    const document: AvatarDocument = parser.json;
    return {
      name: 'FroCacheToon',
      beforeRoot() {
        for (const material of document.materials ?? []) {
          if (material.extras?.uts2) delete material.normalTexture;
        }
        omitUnusedMorphTargets(document);
        return null;
      },
      loadTexture(index) {
        if (!unityTextures) return null;
        const source = document.textures?.[index]?.source;
        const image = source === undefined ? undefined : document.images?.[source];
        const texture = image && unityTextures.get(image.name);
        if (!texture)
          throw new Error(`AssetBundleにテクスチャ${image?.name ?? index}がありません。`);
        parser.associations.set(texture, { textures: index });
        return Promise.resolve(texture);
      },
    };
  });
}

const loader = createLoader();

export async function decodeAvatar(
  bytes: ArrayBuffer,
  unityTextures?: ReadonlyMap<string, Texture>,
): Promise<Avatar> {
  const gltf = await (unityTextures ? createLoader(unityTextures) : loader).parseAsync(bytes, '');
  batchAvatarMeshes(gltf);
  applyHomeMaterials(gltf.scene);
  return { scene: gltf.scene, animations: gltf.animations };
}
