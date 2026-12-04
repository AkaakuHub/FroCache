import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  MeshBasicMaterial,
  PlaneGeometry,
  type Texture,
} from 'three';

export function createGateGlyphs(
  circle: Texture,
  triangle: Texture,
  square: Texture,
  capacity: number,
) {
  const kinds = new InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(
    DynamicDrawUsage,
  );
  const geometry = new PlaneGeometry(1.55, 1.55).setAttribute('glyphKind', kinds);
  const material = new MeshBasicMaterial({ map: circle, alphaTest: 0.45, toneMapped: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.triangleGlyph = { value: triangle };
    shader.uniforms.squareGlyph = { value: square };
    shader.vertexShader =
      'attribute float glyphKind;\nflat varying float vGlyphKind;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nvGlyphKind = glyphKind;',
      );
    shader.fragmentShader =
      'uniform sampler2D triangleGlyph;\nuniform sampler2D squareGlyph;\nflat varying float vGlyphKind;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        vec2 dx = dFdx(vMapUv);
        vec2 dy = dFdy(vMapUv);
        if (vGlyphKind < 0.5) diffuseColor *= textureGrad(map, vMapUv, dx, dy);
        else if (vGlyphKind < 1.5) diffuseColor *= textureGrad(triangleGlyph, vMapUv, dx, dy);
        else diffuseColor *= textureGrad(squareGlyph, vMapUv, dx, dy);
      `,
      );
  };
  material.addEventListener('dispose', () => {
    triangle.dispose();
    square.dispose();
  });
  let changed = false;
  return {
    geometry,
    material,
    setKind(index: number, kind: number) {
      if (kinds.getX(index) === kind) return;
      kinds.setX(index, kind);
      kinds.addUpdateRange(index, 1);
      changed = true;
    },
    update() {
      if (!changed) return;
      kinds.needsUpdate = true;
      changed = false;
    },
  };
}
