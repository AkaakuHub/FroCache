import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lanePosition, path } from './course';
import { shoulderInnerOffset as inner, shoulderSections } from './courseSections';
import type { ShoulderBounds } from './refugeVisibility';
import { game, refugePanel } from './runner';

const asphalt = new Color(0x4e4941);
const fractured = new Color(0x3a342e);
const paint = new Color(0xe7af52);
const seam = new Color(0x201d18);
const fissure = new Color(0x19110c);
const fractureEdge = new Color(0xbb793c);

function shoulder(distance: number, samples: number[], side: number) {
  const coordinates: number[] = [];
  const colors: number[] = [];
  const flex: number[] = [];
  const indices: number[] = [];
  const center = side * game.refugeOffset;
  const half = game.refugeHalfWidth;
  const hinge = path(distance, center + side * inner);
  const start = samples[0];
  const end = samples[samples.length - 1];

  function strip(
    a: number,
    b: number,
    left: number,
    right: number,
    tint: Color,
    height = 0,
    across = 0,
  ) {
    const first = flex.length;
    const vertices = [
      [a, left],
      [b, left + across],
      [a, right],
      [b, right + across],
    ];
    indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
    for (const [at, offset] of vertices) {
      const point = path(at, center + side * offset);
      coordinates.push(point.x, point.y + height, point.z + distance - at);
      colors.push(tint.r, tint.g, tint.b);
      flex.push(Math.max(0, Math.min(1, (at - start) * 2, (end - at) * 2, (offset - inner) * 5)));
    }
  }

  function geometry() {
    const mesh = new BufferGeometry()
      .setIndex(indices)
      .setAttribute('position', new Float32BufferAttribute(coordinates, 3))
      .setAttribute('color', new Float32BufferAttribute(colors, 3))
      .setAttribute('flex', new Float32BufferAttribute(flex, 1));
    const packedHinge = new Float32Array(flex.length * 2);
    for (let index = 0; index < packedHinge.length; index += 2) {
      packedHinge[index] = hinge.x;
      packedHinge[index + 1] = hinge.y;
    }
    mesh.setAttribute('hinge', new Float32BufferAttribute(packedHinge, 2));
    return { mesh, count: indices.length };
  }

  for (let index = 0; index < samples.length - 1; index++) {
    const a = samples[index];
    const b = samples[index + 1];
    strip(a, b, inner, half, index % 3 === 1 ? fractured : asphalt);
    strip(a, b, half - 0.025, half, fractured, 0.025);
    if (index % 3 !== 1) strip(a, b, inner + 0.025, inner + 0.068, paint, 0.022);
    if (index % 4 === 2) strip(a + (b - a) * 0.6, b, inner, half * 0.26, seam, 0.018);
  }
  const deck = geometry();
  coordinates.length = colors.length = flex.length = indices.length = 0;
  const span = half - inner;
  for (const { a, b, from, to, width } of game.refugeCracks) {
    const begin = distance + a;
    const end = distance + b;
    const left = inner + (from - width) * span;
    const right = inner + (from + width) * span;
    const across = (to - from) * span;
    strip(begin, end, left, right, fractureEdge, 0.026, across);
    strip(begin, end, left, right - width * span * 0.6, fissure, 0.032, across);
  }
  return { deck, cracks: geometry() };
}

export function createRefugeGeometry() {
  const deck: BufferGeometry[] = [];
  const cracks: BufferGeometry[] = [];
  const offsets = [0];
  const bounds: ShoulderBounds[] = [];
  const cracksByPanel = new Map<number, { start: number; count: number }>();
  let deckIndices = 0;
  let crackIndices = 0;
  for (const { gate, distance, samples } of shoulderSections) {
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const lane of [-1, 3]) {
      const panel = refugePanel(gate, lane);
      const section = shoulder(distance, samples, Math.sign(lanePosition(lane)));
      section.deck.mesh.computeBoundingBox();
      const deckBounds = section.deck.mesh.boundingBox;
      if (deckBounds) {
        minZ = Math.min(minZ, deckBounds.min.z);
        maxZ = Math.max(maxZ, deckBounds.max.z);
      }
      for (const { mesh: geometry } of [section.deck, section.cracks]) {
        const packedPanels = new Float32Array(geometry.attributes.position.count * 2);
        for (let offset = 0; offset < packedPanels.length; offset += 2) {
          packedPanels[offset] = distance;
          packedPanels[offset + 1] = panel;
        }
        geometry.setAttribute('panel', new Float32BufferAttribute(packedPanels, 2));
      }
      deck.push(section.deck.mesh);
      cracks.push(section.cracks.mesh);
      deckIndices += section.deck.count;
      const count = section.cracks.count;
      cracksByPanel.set(panel, { start: crackIndices, count });
      crackIndices += count;
    }
    offsets.push(deckIndices);
    bounds.push({ distance, minZ, maxZ });
  }
  const pieces = [...deck, ...cracks];
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  for (const range of cracksByPanel.values()) range.start += deckIndices;
  return { geometry, offsets, bounds, cracksByPanel };
}
