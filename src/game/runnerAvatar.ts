import {
  AnimationMixer,
  Box3,
  CircleGeometry,
  Euler,
  type Group,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Quaternion,
  Vector3,
} from 'three';
import type { AvatarId } from '../assets/catalog';
import { readManifest } from '../assets/manifest';
import { disposeMeshes, fitAvatar } from '../stage/avatarGeometry';
import { type Avatar, decodeAvatar } from '../stage/decodeAvatar';
import { createHairContact } from '../stage/hairContact';
import type { StageHandoff, StagePlacement } from '../stage/scene';
import { courseLayer, homeLayer, setAvatarLayer } from '../stage/world';
import { floorBasis } from './courseBasis';

export function createRunnerTilt() {
  const frame = new Matrix4();
  const ground = new Quaternion();
  const motion = new Quaternion();
  const lean = new Euler();
  return (actor: Group, distance: number, contact: number, pitch: number, roll: number) => {
    actor.quaternion.identity();
    if (contact > 0) {
      ground.setFromRotationMatrix(floorBasis(distance, frame));
      actor.quaternion.slerp(ground, contact);
    }
    actor.quaternion.multiply(motion.setFromEuler(lean.set(pitch, 0, roll)));
  };
}

export function placeRunnerBody(
  actor: Group,
  x: number,
  y: number,
  z: number,
  slide: number,
  progress: number,
) {
  const fall = MathUtils.smoothstep(progress, 0.14, 0.67);
  const stumble = Math.sin(Math.PI * Math.min(1, progress / 0.42));
  actor.position.set(x + fall * 0.18, y + stumble * 0.12, z - fall * 0.42);
  actor.scale.set(1, 1 - Math.max(slide * 0.56, stumble * 0.17), 1);
  return fall;
}

export function createFallSupport() {
  const body = new Box3();
  const frame = new Matrix4();
  const normal = new Vector3();
  const anchor = new Vector3();
  const corner = new Vector3();
  return (
    actor: Group,
    holder: Group,
    distance: number,
    ground: { x: number; y: number; z: number },
    fallen: boolean,
  ) => {
    if (!fallen) {
      body.makeEmpty();
      return;
    }
    actor.updateWorldMatrix(true, true);
    if (body.isEmpty()) {
      body.setFromObject(holder, true);
      body.applyMatrix4(frame.copy(actor.matrixWorld).invert());
    }
    normal.setFromMatrixColumn(floorBasis(distance, frame), 1);
    anchor.set(ground.x, ground.y, ground.z);
    let clearance = 0.025;
    for (const x of [body.min.x, body.max.x])
      for (const y of [body.min.y, body.max.y])
        for (const z of [body.min.z, body.max.z]) {
          corner.set(x, y, z).applyMatrix4(actor.matrixWorld).sub(anchor);
          clearance = Math.min(clearance, corner.dot(normal));
        }
    actor.position.y += (0.025 - clearance) / normal.y;
  };
}

export function createRunnerShadow(scene: Group) {
  const shadow = new Mesh(
    new CircleGeometry(0.74, 22),
    new MeshBasicMaterial({
      color: 0x141414,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  shadow.geometry.rotateX(-Math.PI / 2);
  scene.add(shadow);
  const frame = new Matrix4();
  const normal = new Vector3();
  return (
    ground: { x: number; y: number; z: number },
    distance: number,
    lift: number,
    strength: number,
  ) => {
    shadow.visible = strength > 0;
    if (!shadow.visible) return;
    shadow.quaternion.setFromRotationMatrix(floorBasis(distance, frame));
    normal.setFromMatrixColumn(frame, 1);
    shadow.material.opacity = 0.22 * (1 - lift / 2) * strength;
    shadow.position.set(ground.x, ground.y, ground.z).addScaledVector(normal, 0.052);
  };
}

function placeRunnerAvatar(holder: Group, avatar: Object3D, placement?: StagePlacement) {
  if (placement) {
    holder.position.copy(placement.position);
    holder.scale.copy(placement.scale);
    holder.add(avatar);
  } else {
    fitAvatar(holder, avatar);
  }
  holder.rotation.y = Math.PI;
}

function runnerMotion(gltf: Avatar, handoff?: StageHandoff) {
  const stand = gltf.animations.find((clip) => clip.name === 'Standing@loop');
  const run = gltf.animations.find((clip) => clip.name === 'Running@loop');
  if (!run || !stand) throw new Error('走行モーションを読み込めませんでした。');
  const mixer = handoff?.mixer ?? new AnimationMixer(gltf.scene);
  const hair = handoff?.hair ?? createHairContact(gltf.scene);
  const idle = mixer.clipAction(stand);
  if (!handoff || handoff.clip === stand) idle.play();
  const running = mixer.clipAction(run);
  let wasActive = handoff?.clip === run;
  return {
    update(active: boolean, alive: boolean, speed: number, delta: number) {
      if (active !== wasActive && (active || alive)) {
        const [next, last] = active ? [running, idle] : [idle, running];
        next.reset().play().crossFadeFrom(last, 0.16, false);
      }
      wasActive = active;
      running.timeScale = speed;
      hair.restore();
      mixer.update(Math.min(0.1, delta));
      hair.solve();
    },
    dispose() {
      hair.restore();
      mixer.stopAllAction();
    },
  };
}

export function createRunnerAvatar(holder: Group) {
  let avatar: Object3D | undefined;
  let owned = false;
  let motion: ReturnType<typeof runnerMotion> | undefined;
  return {
    get motion() {
      return motion;
    },
    set(gltf: Avatar, ownedAvatar: boolean, handoff?: StageHandoff) {
      avatar = gltf.scene;
      owned = ownedAvatar;
      placeRunnerAvatar(holder, avatar, handoff);
      motion = runnerMotion(gltf, handoff);
    },
    detach() {
      motion?.dispose();
      motion = undefined;
      if (!avatar) return;
      holder.remove(avatar);
      if (owned) disposeMeshes(avatar);
      avatar = undefined;
    },
  };
}

export function warmRunnerAvatar(
  holder: Group,
  avatar: Object3D,
  placement: StagePlacement,
  render: () => void,
) {
  const parent = avatar.parent;
  if (!parent) throw new Error('アバターをホームに配置できませんでした。');
  try {
    setAvatarLayer(avatar, courseLayer);
    placeRunnerAvatar(holder, avatar, placement);
    render();
  } finally {
    setAvatarLayer(avatar, homeLayer);
    parent.add(avatar);
  }
}

export async function fetchAvatar(id: AvatarId, signal: AbortSignal) {
  const manifest = await readManifest(id, signal);
  const url = new URL(manifest.url);
  url.pathname = url.pathname.replace('/api/binary/', '/api/whole/');
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('アバターを読み込めませんでした。');
  return decodeAvatar(await response.arrayBuffer());
}
