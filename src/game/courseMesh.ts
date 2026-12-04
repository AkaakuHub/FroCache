import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  type Texture,
} from 'three';
import { createCourseMaterial } from './cel';
import { cycle, path, spaceEnd, spaceStart } from './course';
import { laneHalfWidth, courseSamples as samples } from './courseSections';
import { paintRoad } from './roadPaint';
import { game } from './runner';

export function createCourse(gradientMap: Texture) {
  const roadVertices: number[] = [];
  const roadColors: number[] = [];
  const paint: number[] = [];
  const offsets = [0];
  const lanes = [-1, 0, 1].map((lane) => ({
    lane,
    tint: new Color(lane === 0 ? 0x34312c : 0x272623),
  }));
  function ribbon(a: number, b: number, lane: number, tint: Color, dash: number) {
    const edge = (distance: number, side: number) => {
      const point = path(distance, lane + side * laneHalfWidth);
      return [point.x, point.y, point.z - distance];
    };
    const al = edge(a, -1);
    const ar = edge(a, 1);
    const bl = edge(b, -1);
    const br = edge(b, 1);
    roadVertices.push(...al, ...bl, ...ar, ...ar, ...bl, ...br);
    for (const side of [-1, -1, 1, 1, -1, 1]) {
      roadColors.push(tint.r, tint.g, tint.b);
      paint.push(side * laneHalfWidth, dash);
    }
  }
  for (let index = 1; index < samples.length; index++) {
    const a = samples[index - 1];
    const b = samples[index];
    const mid = (a + b) / 2;
    if (mid < spaceStart || mid >= spaceEnd) {
      for (const { lane, tint } of lanes) ribbon(a, b, lane, tint, Number(index % 4 <= 1));
    }
    offsets.push(roadVertices.length / 3);
  }

  const roadGeometry = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(roadVertices, 3))
    .setAttribute('color', new Float32BufferAttribute(roadColors, 3))
    .setAttribute('roadPaint', new Float32BufferAttribute(paint, 2));
  roadGeometry.computeVertexNormals();
  const material = createCourseMaterial({ vertexColors: true, side: DoubleSide, gradientMap });
  paintRoad(material);
  const nextGeometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(roadGeometry.attributes))
    nextGeometry.setAttribute(name, attribute);
  const root = new Group();
  const meshes = [new Mesh(roadGeometry, material), new Mesh(nextGeometry, material)];
  for (const mesh of meshes) {
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  let previousDistance = Number.NaN;

  function firstSample(distance: number) {
    let left = 0;
    let right = samples.length - 1;
    while (left < right) {
      const mid = (left + right) >>> 1;
      if (samples[mid] < distance) left = mid + 1;
      else right = mid;
    }
    return left;
  }
  return {
    root,
    move(distance: number) {
      if (distance === previousDistance) return;
      previousDistance = distance;
      const other = distance + (distance < cycle / 2 ? cycle : -cycle);
      for (let index = 0; index < meshes.length; index++) {
        const mesh = meshes[index];
        const current = index === 0 ? distance : other;
        const first = offsets[Math.max(0, firstSample(current - game.cameraDistance - 24) - 1)];
        const end = offsets[firstSample(current + game.viewDistance + game.cameraDistance + 48)];
        mesh.position.z = current;
        mesh.visible = end > first;
        mesh.geometry.setDrawRange(first, end - first);
      }
    },
  };
}
