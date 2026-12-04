import {
  BoxGeometry,
  type BufferGeometry,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  TorusGeometry,
  Vector3,
} from 'three';
import boardUrl from '../../unity/Assets/FroCache/Resources/RunnerArt/board.png';
import { createCourseMaterial } from './cel';
import { cycle, inSpace, orbitRadius, path, star, travel } from './course';
import { floorBasis } from './courseBasis';
import { gateEntrance } from './courseEntrance';
import { animateGateMaterial } from './gateArrivalMaterial';
import { archGeometry } from './gateGeometry';
import { createGateGlyphs } from './gateGlyphs';
import { createGateLayout } from './gateLayout';
import { game, Jump, postureAt, type Run, Slide } from './runner';
import { glyphs } from './runnerArt';

export function createRunnerGates(scene: Group, gradientMap: Texture) {
  const entrance = { value: 1 };
  const stream = new Group();
  scene.add(stream);
  function batch(
    geometry: BufferGeometry,
    material: Material,
    castShadow: boolean,
    receiveShadow: boolean,
    instances = game.rows.length * 3,
  ) {
    geometry.setAttribute(
      'gateDistance',
      new InstancedBufferAttribute(new Float32Array(instances), 1),
    );
    const mesh = new InstancedMesh(geometry, material, instances);
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    stream.add(mesh);
    return mesh;
  }

  const loader = new TextureLoader();
  const loads: Promise<void>[] = [];
  function colorTexture(url: string) {
    let finish: () => void = () => {};
    loads.push(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const texture = loader.load(url, finish, undefined, finish);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }

  const arch = batch(
    archGeometry(),
    createCourseMaterial({ vertexColors: true, gradientMap }),
    true,
    true,
  );
  const board = batch(
    new BoxGeometry(),
    createCourseMaterial({
      map: colorTexture(boardUrl),
      gradientMap,
      emissive: 0xbc6636,
      emissiveIntensity: 0.22,
    }),
    true,
    true,
  );
  const ring = batch(
    new TorusGeometry(game.flightRadius, 0.085, 5, 32),
    createCourseMaterial({ color: 0xa48042, gradientMap }),
    false,
    false,
  );
  const arc = batch(
    new TorusGeometry(game.flightRadius, 0.085, 5, 11, (Math.PI * 2) / 3),
    ring.material,
    false,
    false,
    9,
  );
  const [circle, triangle, square] = glyphs.map(colorTexture);
  const glyphBatch = createGateGlyphs(circle, triangle, square, game.rows.length * 3);
  const symbol = batch(glyphBatch.geometry, glyphBatch.material, false, false);
  const batches = [arch, board, ring, arc, symbol];
  const entranceCounts = new Map<InstancedMesh, number>();
  const dirty = new Set<InstancedMesh>();
  const materials = new Set(batches.map((mesh) => mesh.material));
  for (const material of materials) animateGateMaterial(material, entrance);
  function place(mesh: InstancedMesh, matrix: Matrix4, distance: number | undefined) {
    const index = mesh.count++;
    const offset = index * 16;
    if (
      matrix.elements.some(
        (entry, i) => Math.fround(entry) !== mesh.instanceMatrix.array[offset + i],
      )
    ) {
      mesh.setMatrixAt(index, matrix);
      mesh.instanceMatrix.addUpdateRange(offset, 16);
      dirty.add(mesh);
    }
    if (distance !== undefined) mesh.geometry.attributes.gateDistance.setX(index, distance);
  }
  const hurdle = new Matrix4().makeScale(2.48, 0.69, 0.52).setPosition(0, 0.345, 0.06);
  const beam = new Matrix4().makeScale(2.48, 0.54, 0.52).setPosition(0, 1.415, 0.06);
  const rows = game.rows.map(({ at }, index) => {
    const distance = travel(at);
    const floating = inSpace(at);
    const floor = floorBasis(distance, new Matrix4());
    const anchors = Array.from({ length: 3 }, (_, lane) => {
      const origin = path(distance, floating ? 0 : lane - 1);
      if (!floating) return floor.clone().setPosition(origin.x, origin.y, origin.z);
      const anchor = star(index, lane);
      return new Matrix4().makeTranslation(origin.x + anchor.x, origin.y + anchor.y + 1.05, 0);
    });
    return { distance, floating, anchors };
  });
  const layout = createGateLayout(rows);
  const anchor = new Matrix4();
  const motion = new Matrix4();
  const local = new Matrix4();
  const placement = new Matrix4();
  const rotation = new Euler();
  const collapseScale = new Vector3();
  let previousRun: Run | undefined;
  let previousElapsed = Number.NaN;
  let previousDaylight = Number.NaN;

  function cullEnteringGates(progress: number) {
    for (const [mesh, total] of entranceCounts) {
      const distances = mesh.geometry.attributes.gateDistance;
      let count = 0;
      while (count < total && gateEntrance(progress, distances.getX(count)) > 0) count++;
      mesh.count = count;
      mesh.visible = count > 0;
    }
  }

  return {
    ready: Promise.all(loads),
    draw(run: Run, lap: number, distance: number, daylight: number, arrival: number) {
      stream.position.z = distance;
      const arrivalChanged = arrival !== entrance.value;
      entrance.value = arrival;
      if (previousRun === run && previousElapsed === run.elapsed && previousDaylight === daylight) {
        if (arrivalChanged && run.elapsed === 0) cullEnteringGates(arrival);
        return;
      }
      previousRun = run;
      previousElapsed = run.elapsed;
      previousDaylight = daylight;
      if (!layout.update(run, lap, distance, daylight)) {
        if (arrivalChanged && run.elapsed === 0) cullEnteringGates(arrival);
        return;
      }
      for (const mesh of batches) mesh.count = 0;
      for (const [index, row] of rows.entries()) {
        const level = layout.levels[index];
        if (level < 0) continue;
        const falling = index === layout.fallingRow;
        const collapse = layout.fallProgress;
        const z = (lap - level) * cycle - row.distance;
        const gateDistance = run.elapsed === 0 ? -z - distance : undefined;
        const lean = falling ? Math.min(1, collapse * 3) : 0;
        const fall = falling ? collapse * collapse : 0;
        for (const [lane, transform] of row.anchors.entries()) {
          anchor.copy(transform);
          anchor.elements[14] += z;
          const glyphHeight = row.floating ? 0 : 2.18;
          if (falling) {
            const direction = lane === 0 ? -1 : 1;
            motion
              .makeRotationFromEuler(
                rotation.set(0.52 * fall, 0, direction * (0.18 * lean + 0.95 * fall)),
              )
              .scale(collapseScale.setScalar(1 - fall))
              .setPosition(0.66 * direction * fall, -2.65 * fall, 0);
            anchor.multiply(motion);
            local
              .makeRotationZ(-0.7 * direction * fall)
              .setPosition(0.85 * direction * fall, glyphHeight - 0.8 * fall, 0.5);
          } else {
            local.makeTranslation(0, glyphHeight, 0.5);
          }
          glyphBatch.setKind(symbol.count, run.gates[index][lane]);
          place(symbol, placement.multiplyMatrices(anchor, local), gateDistance);
          if (row.floating) {
            const scale = orbitRadius(level) / game.flightRadius;
            if (falling) {
              for (let section = 0; section < 3; section++) {
                const angle = (section * Math.PI * 2) / 3;
                const outward = 0.38 * lean + 2.4 * fall;
                local
                  .makeRotationZ(angle + (section - 1) * fall * 0.48)
                  .scale(collapseScale.setScalar(scale))
                  .setPosition(
                    Math.cos(angle + Math.PI / 3) * outward,
                    Math.sin(angle + Math.PI / 3) * outward,
                    -0.48 * section * fall,
                  );
                place(arc, placement.multiplyMatrices(anchor, local), gateDistance);
              }
            } else {
              local.makeScale(scale, scale, scale);
              place(ring, placement.multiplyMatrices(anchor, local), gateDistance);
            }
          } else {
            place(arch, anchor, gateDistance);
            const stance = postureAt(index, lane, level);
            if (stance === Jump || stance === Slide)
              place(
                board,
                placement.multiplyMatrices(anchor, stance === Jump ? hurdle : beam),
                gateDistance,
              );
          }
        }
      }
      for (const mesh of batches) {
        mesh.visible = mesh.count > 0;
        if (run.elapsed === 0) entranceCounts.set(mesh, mesh.count);
        if (run.elapsed === 0 && mesh.count)
          mesh.geometry.attributes.gateDistance.needsUpdate = true;
      }
      for (const mesh of dirty) mesh.instanceMatrix.needsUpdate = true;
      dirty.clear();
      glyphBatch.update();
      // At the start line, every batch is ordered from the nearest gate to the farthest.
      if (run.elapsed === 0) cullEnteringGates(arrival);
    },
    dispose() {
      stream.removeFromParent();
      for (const mesh of batches) {
        mesh.removeFromParent();
        mesh.dispose();
        mesh.geometry.dispose();
      }
      for (const material of materials) {
        if ('map' in material && material.map instanceof Texture) material.map.dispose();
        material.dispose();
      }
    },
  };
}
