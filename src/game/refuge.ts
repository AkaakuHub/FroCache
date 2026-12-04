import {
  BoxGeometry,
  Color,
  DoubleSide,
  type Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
} from 'three';
import { cycle, lanePosition, path, travel } from './course';
import { createRefugeGeometry } from './refugeGeometry';
import { shoulderRearLimit, visitVisibleShoulders } from './refugeVisibility';
import { game, gateTime, type Run, refugePanel, refugeWarning } from './runner';

export function createRefuges(scene: Group) {
  const motion = new Vector3();
  const daylight = { value: 1 };
  const nightTint = new Color(0x503e38);
  const dayTint = new Color(0x846d54);
  const material = new ShaderMaterial({
    fog: true,
    vertexColors: true,
    side: DoubleSide,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      daylight,
      motion: { value: motion },
      warningPanel: { value: -1 },
      elapsed: { value: 0 },
      shoulderGap: { value: 0 },
      cycleLength: { value: cycle },
      fallDuration: { value: game.fallDuration },
    },
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec2 panel;
      attribute vec2 hinge;
      attribute float flex;
      uniform float warningPanel;
      uniform float elapsed;
      uniform float shoulderGap;
      uniform vec3 motion;
      uniform float cycleLength;
      uniform float fallDuration;
      varying vec3 tint;
      void main() {
        float z = motion.x - panel.x;
        z -= floor(z / cycleLength + 0.5) * cycleLength;
        tint = color;
        bool warning = panel.y == warningPanel;
        float age = motion.y;
        bool broken = panel.y == motion.z;
        vec3 vertex = position;
        if (warning) {
          float tremor = sin(elapsed * 47.0 + panel.x) * 0.033;
          vertex.y += tremor * flex;
        }
        if (broken) {
          float side = 2.0 * mod(panel.y, 2.0) - 1.0;
          float t = min(1.0, age / fallDuration);
          float angle = -side * (2.1 * t - 0.6 * t * t);
          float s = sin(angle), c = cos(angle);
          vertex.xy = hinge + mat2(c, s, -s, c) * (vertex.xy - hinge);
          vertex.x += side * 1.5 * t * t;
          vertex.y -= 12.0 * t * t;
        }
        vertex.x += (2.0 * mod(panel.y, 2.0) - 1.0) * shoulderGap;
        vertex.z += z;
        vec4 mvPosition = modelViewMatrix * vec4(vertex, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float daylight;
      varying vec3 tint;
      void main() {
        gl_FragColor = vec4(tint * mix(0.18, 1.0, daylight), 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  const { geometry, offsets, bounds, cracksByPanel } = createRefugeGeometry();
  const mesh = new Mesh(geometry, [material]);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const debris = new InstancedMesh(
    new BoxGeometry(0.14, 0.06, 0.19),
    new MeshBasicMaterial({ color: 0xc29656 }),
    14,
  );
  debris.frustumCulled = false;
  debris.visible = false;
  scene.add(debris);
  const fragment = new Matrix4();
  let previousDistance = Number.NaN;
  let previousWarning = -1;
  let previousBroken = -1;
  let visibleRanges = 0;
  function addRange(start: number, count: number) {
    if (count <= 0) return;
    const group = geometry.groups[visibleRanges++];
    if (group) {
      group.start = start;
      group.count = count;
    } else geometry.addGroup(start, count, 0);
  }
  const addVisibleRange = (first: number, end: number) => {
    addRange(offsets[first], offsets[end] - offsets[first]);
  };
  function addCracks(panel: number) {
    const range = cracksByPanel.get(panel);
    if (range) addRange(range.start, range.count);
  }
  return {
    arrive(position: Vector3, progress: number) {
      mesh.visible = progress > 0;
      mesh.position.copy(position);
      material.uniforms.shoulderGap.value = 4 * (1 - progress);
    },
    draw(run: Run, lane: number, distance: number, day: number) {
      const warning = refugeWarning(run, lane);
      const age = run.elapsed - run.fellAt;
      const broken =
        age < game.fallDuration + shoulderRearLimit / game.speed
          ? refugePanel(run.fellGate, run.fellLane)
          : -1;
      if (
        distance !== previousDistance ||
        warning !== previousWarning ||
        broken !== previousBroken
      ) {
        previousDistance = distance;
        previousWarning = warning;
        previousBroken = broken;
        visibleRanges = 0;
        visitVisibleShoulders(bounds, distance, addVisibleRange);
        addCracks(warning);
        if (broken !== warning) addCracks(broken);
        geometry.groups.length = visibleRanges;
      }
      daylight.value = day;
      motion.set(distance, Math.min(game.fallDuration, age), broken);
      material.uniforms.warningPanel.value = warning;
      material.uniforms.elapsed.value = run.elapsed;
      debris.visible = age < game.fallDuration;
      if (debris.visible) {
        debris.material.color.lerpColors(nightTint, dayTint, day);
        const side = Math.sign(lanePosition(run.fellLane));
        const at = travel(gateTime(run.fellGate) % game.duration);
        const origin = path(at, lanePosition(run.fellLane));
        const offset = distance - at;
        const z = offset - Math.round(offset / cycle) * cycle;
        for (let index = 0; index < debris.count; index++) {
          const angle = index * 2.4;
          fragment.makeRotationX(angle + age * (6 + index));
          fragment.setPosition(
            origin.x + side * age * (1.6 + Math.cos(angle) * 1.4),
            origin.y + 0.45 + (2.3 + (index % 4)) * age - 12 * age * age,
            origin.z + z + Math.sin(angle) * (0.38 + 2 * age),
          );
          debris.setMatrixAt(index, fragment);
        }
        debris.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
