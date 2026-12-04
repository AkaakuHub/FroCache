import { BoxGeometry, Color, Float32BufferAttribute } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function archGeometry() {
  const pieces: BoxGeometry[] = [];
  function piece(w: number, h: number, d: number, x: number, y: number, paint: number, angle = 0) {
    const box = new BoxGeometry(w, h, d).rotateZ(angle).translate(x, y, 0);
    const tint = new Color(paint);
    const colors = new Float32Array(box.attributes.position.count * 3);
    for (let index = 0; index < colors.length; index += 3) tint.toArray(colors, index);
    box.setAttribute('color', new Float32BufferAttribute(colors, 3));
    pieces.push(box);
  }
  for (const side of [-1, 1]) {
    const x = side * 1.15;
    piece(0.52, 0.18, 0.78, x, 0.09, 0x36312a);
    piece(0.32, 1.78, 0.59, x, 1.03, 0xc9bc9c);
    piece(0.4, 0.075, 0.63, x, 1.88, 0xa48042);
  }
  for (let index = 0; index < 7; index++) {
    const angle = (Math.PI * (index + 0.5)) / 7;
    piece(
      0.54,
      0.33,
      0.58,
      1.15 * Math.cos(angle),
      1.87 + 1.15 * Math.sin(angle),
      index === 3 ? 0xa48042 : 0xc9bc9c,
      angle - Math.PI / 2,
    );
  }
  const geometry = mergeGeometries(pieces);
  for (const box of pieces) box.dispose();
  return geometry;
}
