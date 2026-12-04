import { InstancedMesh, MeshBasicMaterial, Object3D, SphereGeometry } from 'three';

export function createRefugeSweat() {
  const mesh = new InstancedMesh(
    new SphereGeometry(1, 5, 4),
    new MeshBasicMaterial({ color: 0xe5fafa }),
    4,
  );
  const drop = new Object3D();
  mesh.frustumCulled = false;
  return {
    mesh,
    draw(elapsed: number, active: boolean) {
      mesh.visible = active;
      if (!active) return 0;
      for (let index = 0; index < mesh.count; index++) {
        const age = (elapsed * 1.8 + index * 0.25) % 1;
        const side = index % 2 === 0 ? -1 : 1;
        const scale = Math.sin(Math.PI * age) * 0.075;
        drop.position.set(
          side * (0.58 + age * 0.62),
          1.88 + age * 0.73 - age * age * 1.3,
          0.14 + 0.35 * age,
        );
        drop.scale.set(scale * 0.62, scale * 1.5, scale * 0.62);
        drop.rotation.z = -side * 0.53;
        drop.updateMatrix();
        mesh.setMatrixAt(index, drop.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      return 0.13 * Math.sin(elapsed * 14) + 0.035 * Math.sin(elapsed * 23);
    },
  };
}
