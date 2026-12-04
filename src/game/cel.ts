import {
  DataTexture,
  MeshToonMaterial,
  type MeshToonMaterialParameters,
  NearestFilter,
  RedFormat,
  ShaderChunk,
} from 'three';

const offsets = [
  'vec2(0.0, 0.0)',
  'vec2(0.65, 0.65)',
  'vec2(-0.65, 0.65)',
  'vec2(0.65, -0.65)',
  'vec2(-0.65, -0.65)',
];

// Keep the five hardware PCF taps and skip rotating the kernel per pixel.
const courseShadows = ShaderChunk.shadowmap_pars_fragment
  .replace(
    'shadowCoord.xyz /= shadowCoord.w;',
    'if ( shadowIntensity <= 0.0 ) return 1.0;\n shadowCoord.xyz /= shadowCoord.w;',
  )
  .replace(
    /vogelDiskSample\( ([0-4]), 5, phi \)/gu,
    (_match, index: string) => offsets[Number(index)],
  )
  .replace(
    'return mix( 1.0, shadow, shadowIntensity );',
    `vec2 border = min( shadowCoord.xy, vec2( 1.0 ) - shadowCoord.xy );
     float edgeFade = smoothstep( 0.0, 0.035, min( border.x, border.y ) );
     return mix( 1.0, shadow, shadowIntensity * edgeFade );`,
  );

const courseShadowCoords = ShaderChunk.shadowmap_vertex.replace(
  /shadowWorldPosition = worldPosition \+ vec4\( shadowWorldNormal \* directionalLightShadows\[ i \]\.shadowNormalBias, 0 \);\s+vDirectionalShadowCoord\[ i \] = directionalShadowMatrix\[ i \] \* shadowWorldPosition;/u,
  `if ( receiveShadow && directionalLightShadows[ i ].shadowIntensity > 0.0 ) {
    shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );
    vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;
  } else {
    vDirectionalShadowCoord[ i ] = vec4( 0.0, 0.0, 0.0, 1.0 );
  }`,
);

export function createCourseMaterial(parameters: MeshToonMaterialParameters) {
  const material = new MeshToonMaterial(parameters);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'uniform bool receiveShadow;\n' +
      shader.vertexShader.replace('#include <shadowmap_vertex>', () => courseShadowCoords);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <shadowmap_pars_fragment>',
      () => courseShadows,
    );
  };
  return material;
}

export function createCelRamp() {
  const ramp = new DataTexture(new Uint8Array([92, 165, 255]), 3, 1, RedFormat);
  ramp.minFilter = ramp.magFilter = NearestFilter;
  ramp.needsUpdate = true;
  return ramp;
}
