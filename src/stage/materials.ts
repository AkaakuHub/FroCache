import {
  BackSide,
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  SkinnedMesh,
  SRGBColorSpace,
  Vector3,
  Vector4,
} from 'three';
import toon from './toon.glsl?raw';

const homeKey = new Vector3(0.34, 0.62, 0.83).normalize();
const toonKey = { value: homeKey.clone() };
const toonExposure = { value: 1 };

export function setAvatarLight(
  x = homeKey.x,
  y = homeKey.y,
  z = homeKey.z,
  exposure = 1,
  blend = 1,
) {
  toonKey.value
    .set(x, y, z)
    .normalize()
    .lerp(homeKey, 1 - blend);
  toonExposure.value = 1 + (exposure - 1) * blend;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function applyHomeMaterials(model: Object3D) {
  const materials = new Map<
    MeshStandardMaterial,
    { surface: MeshBasicMaterial; outline?: MeshBasicMaterial }
  >();
  const prims: Mesh[] = [];
  model.traverse((part) => {
    if (part instanceof Mesh) prims.push(part);
  });

  for (const mesh of prims) {
    const material = mesh.material;
    if (!(material instanceof MeshStandardMaterial)) continue;
    const existing = materials.get(material);
    if (existing) {
      mesh.material = existing.surface;
      mesh.castShadow = true;
      if (existing.outline) addOutline(mesh, existing.outline);
      continue;
    }
    const settings: unknown = material.userData.uts2;
    if (!isRecord(settings) || !isRecord(settings.floats) || !isRecord(settings.colors))
      throw new Error('SDこはくちゃんズの材質データがありません');
    const { floats, colors } = settings;
    const value = (key: string) => {
      const property = floats[key];
      if (typeof property !== 'number') throw new Error(`材質の値がありません（${key}）`);
      return property;
    };
    const color = (key: string) => {
      const property = colors[key];
      if (!Array.isArray(property)) throw new Error(`材質の色がありません（${key}）`);
      const [red, green, blue] = property;
      if (typeof red !== 'number' || typeof green !== 'number' || typeof blue !== 'number')
        throw new Error(`材質の色が正しくありません（${key}）`);
      return new Color().setRGB(red, green, blue, SRGBColorSpace);
    };
    const uniforms = {
      toonShade1: { value: color('_1st_ShadeColor') },
      toonShade2: { value: color('_2nd_ShadeColor') },
      toonSteps: {
        value: new Vector4(
          value('_BaseColor_Step'),
          1 / Math.max(value('_BaseShade_Feather'), 0.0001),
          value('_ShadeColor_Step'),
          1 / Math.max(value('_1st2nd_Shades_Feather'), 0.0001),
        ),
      },
    };
    const surface = new MeshBasicMaterial({
      color: material.color,
      map: material.map,
      alphaMap: material.alphaMap,
      alphaTest: material.alphaTest,
      opacity: material.opacity,
      side: material.side,
      transparent: material.transparent,
      depthWrite: material.depthWrite,
      vertexColors: material.vertexColors,
      fog: false,
      toneMapped: false,
    });
    surface.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      Object.assign(shader.uniforms, { toonKey, toonExposure });
      shader.vertexShader =
        'uniform vec3 toonKey;\nvarying vec3 toonNormal;\nflat varying vec3 toonViewKey;\n' +
        shader.vertexShader.replace(
          /#if defined \( USE_ENVMAP \) \|\| defined \( USE_SKINNING \)([\s\S]*?)#endif/u,
          `$1
          toonNormal = transformedNormal;
          toonViewKey = normalize(mat3(viewMatrix) * toonKey);`,
        );
      shader.fragmentShader =
        'varying vec3 toonNormal;\n' +
        toon +
        '\n' +
        shader.fragmentShader.replace(
          'vec3 outgoingLight = reflectedLight.indirectDiffuse;',
          `vec3 normal = normalize(toonNormal);
          #ifdef DOUBLE_SIDED
            normal *= gl_FrontFacing ? 1.0 : -1.0;
          #endif
          vec3 outgoingLight = shadeToon(reflectedLight.indirectDiffuse, normal);`,
        );
    };
    mesh.material = surface;
    mesh.castShadow = true;

    if (settings.outline !== true) {
      materials.set(material, { surface });
      continue;
    }
    const width = value('_Outline_Width');
    const outline = new MeshBasicMaterial({
      side: BackSide,
      color: color('_Outline_Color'),
      fog: false,
      toneMapped: false,
    });
    outline.onBeforeCompile = (shader) => {
      shader.uniforms.outlineWidth = { value: width * 0.001 };
      shader.vertexShader =
        'uniform float outlineWidth;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed += normal * outlineWidth;',
        );
    };
    materials.set(material, { surface, outline });
    addOutline(mesh, outline);
  }
}

function addOutline(mesh: Mesh, material: MeshBasicMaterial) {
  const shell =
    mesh instanceof SkinnedMesh
      ? new SkinnedMesh(mesh.geometry, material)
      : new Mesh(mesh.geometry, material);
  if (mesh instanceof SkinnedMesh && shell instanceof SkinnedMesh)
    shell.bind(mesh.skeleton, mesh.bindMatrix);
  shell.morphTargetInfluences = mesh.morphTargetInfluences;
  mesh.add(shell);
}
