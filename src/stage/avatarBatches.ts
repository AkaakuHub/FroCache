import {
  BufferAttribute,
  Matrix4,
  MeshStandardMaterial,
  PropertyBinding,
  SkinnedMesh,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function batchAvatarMeshes({ scene, animations }: GLTF) {
  const animatedNodes = new Set(
    animations.flatMap((clip) =>
      clip.tracks.map((track) => PropertyBinding.parseTrackName(track.name).nodeName),
    ),
  );
  const identity = new Matrix4();
  const batches = new Map<string, SkinnedMesh[]>();
  scene.traverse((mesh) => {
    if (
      !(mesh instanceof SkinnedMesh) ||
      !(mesh.material instanceof MeshStandardMaterial) ||
      mesh.material.transparent ||
      !mesh.geometry.index ||
      mesh.morphTargetInfluences ||
      mesh.children.length > 0 ||
      animatedNodes.has(mesh.name) ||
      animatedNodes.has(mesh.uuid) ||
      !mesh.matrix.equals(identity) ||
      !mesh.parent
    ) {
      return;
    }

    const skeletonParent = mesh.skeleton.bones[0]?.parent;
    let parent = mesh.parent;
    while (parent !== skeletonParent) {
      if (
        !parent.parent ||
        !parent.matrix.equals(identity) ||
        animatedNodes.has(parent.name) ||
        animatedNodes.has(parent.uuid)
      ) {
        return;
      }
      parent = parent.parent;
    }

    const attributes: string[] = [];
    for (const [name, attribute] of Object.entries(mesh.geometry.attributes).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      if (!(attribute instanceof BufferAttribute)) return;
      attributes.push(
        [name, attribute.array.constructor.name, attribute.itemSize, attribute.normalized].join(
          '/',
        ),
      );
    }
    const key = [
      mesh.skeleton.uuid,
      mesh.material.uuid,
      mesh.bindMode,
      mesh.bindMatrix.elements.join('/'),
      ...attributes,
    ].join(':');
    const existing = batches.get(key);
    if (existing) existing.push(mesh);
    else batches.set(key, [mesh]);
  });

  for (const [first, ...parts] of batches.values()) {
    if (parts.length === 0) continue;
    const geometry = mergeGeometries([first, ...parts].map((mesh) => mesh.geometry));
    if (!geometry) throw new Error('アバターの描画部品をまとめられませんでした。');
    first.geometry = geometry;
    for (const part of parts) part.removeFromParent();
  }
}
