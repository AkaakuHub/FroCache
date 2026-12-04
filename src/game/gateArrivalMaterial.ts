import { type Material, ShaderChunk } from 'three';
import { gateEntranceTiming } from './courseEntrance';

const { start, end, stagger, limit } = gateEntranceTiming;
const projectGate = ShaderChunk.project_vertex.replace(
  'mvPosition = modelViewMatrix * mvPosition;',
  `float gatePhase = 1.0;
  if (gateArrival < 1.0) {
    float delay = clamp(gateDistance * ${stagger}, 0.0, ${limit});
    gatePhase = smoothstep(${start} + delay, ${end} + delay, gateArrival);
  }
  float gateRise = 7.0 * (1.0 - gatePhase);
  mvPosition.y += gateRise;
  mvPosition = modelViewMatrix * mvPosition;`,
);
const gateWorldPosition = ShaderChunk.worldpos_vertex.replace(
  'worldPosition = modelMatrix * worldPosition;',
  'worldPosition.y += gateRise;\nworldPosition = modelMatrix * worldPosition;',
);

export function animateGateMaterial(material: Material, arrival: { value: number }) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.gateArrival = arrival;
    shader.vertexShader =
      'uniform float gateArrival;\nattribute float gateDistance;\n' +
      shader.vertexShader
        .replace(
          '#include <project_vertex>',
          `${projectGate}\nif (gatePhase == 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`,
        )
        .replace('#include <worldpos_vertex>', gateWorldPosition);
  };
}
