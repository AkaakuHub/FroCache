import { Color, type Material } from 'three';

export function paintRoad(material: Material) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.roadGold = { value: new Color(0xb99559) };
    shader.uniforms.roadDash = { value: new Color(0x726652) };
    shader.vertexShader =
      'attribute vec2 roadPaint;\nvarying vec2 lanePaint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nlanePaint = roadPaint;',
      );
    shader.fragmentShader =
      `varying vec2 lanePaint;
      uniform vec3 roadGold;
      uniform vec3 roadDash;
      float paintCoverage(float distance, float halfWidth, float footprint) {
        return clamp(
          (min(distance + 0.5 * footprint, halfWidth) - max(distance - 0.5 * footprint, -halfWidth)) / footprint,
          0.0, 1.0
        );
      }
      ` +
      shader.fragmentShader
        .replace(
          '#include <logdepthbuf_fragment>',
          `#include <logdepthbuf_fragment>
          // Keep the paint derivatives outside the fog branch.
          float footprint = max(fwidth(lanePaint.x), 0.0001);
          #if defined( USE_FOG ) && !defined( FOG_EXP2 ) && defined( OPAQUE ) && defined( USE_GRADIENTMAP ) && !defined( DITHERING )
            if ( vFogDepth >= fogFar ) {
              gl_FragColor = vec4( fogColor, 1.0 );
              return;
            }
          #endif`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float lateral = abs(lanePaint.x);
          float gold = paintCoverage(lateral - 0.465, 0.016, footprint);
          float dash = lanePaint.y * paintCoverage(lateral - 0.365, 0.013, footprint);
          diffuseColor.rgb = mix(mix(diffuseColor.rgb, roadDash, dash), roadGold, gold);`,
        );
  };
}
