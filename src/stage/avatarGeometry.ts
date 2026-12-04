import { Box3, type Group, Mesh, type Object3D, SkinnedMesh, Texture, Vector3 } from 'three';

import layout from '../../unity/Assets/FroCache/Resources/HomeStage.json';

export function disposeMeshes(...objects: Object3D[]) {
  const resources = new Set<{ dispose: VoidFunction }>();
  const bitmaps = new Set<ImageBitmap>();
  for (const object of objects) {
    object.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      resources.add(part.geometry);
      if (part instanceof SkinnedMesh) resources.add(part.skeleton);
      const materials = Array.isArray(part.material) ? part.material : [part.material];
      for (const material of materials) {
        if (resources.has(material)) continue;
        resources.add(material);
        for (const texture of Object.values(material)) {
          if (!(texture instanceof Texture)) continue;
          resources.add(texture);
          const data: unknown = texture.source.data;
          if (typeof ImageBitmap !== 'undefined' && data instanceof ImageBitmap) bitmaps.add(data);
        }
      }
    });
  }
  for (const resource of resources) resource.dispose();
  for (const bitmap of bitmaps) bitmap.close();
}

export function fitAvatar(holder: Group, avatar: Object3D) {
  holder.position.set(0, 0, 0);
  holder.scale.setScalar(1);
  holder.add(avatar);
  holder.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(avatar);
  const { x, y, z } = bounds.getSize(new Vector3());
  const largest = Math.max(x, y, z);
  if (largest <= 0) return;
  const scale = layout.avatarSize / largest;
  const center = bounds.getCenter(new Vector3());
  holder.scale.setScalar(scale);
  holder.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
}
