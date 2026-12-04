import { type Group, MathUtils, type PerspectiveCamera, Quaternion, Vector2, Vector3 } from 'three';

import layout from '../../unity/Assets/FroCache/Resources/HomeStage.json';

const centerHeight = layout.avatarSize / 2;
const turnDuration = 0.42;
const courseStart = 0.22;
const courseDuration = 0.48;
const finish = courseStart + courseDuration;
const frameLimit = 1 / 20;

export function createEntranceClock() {
  let started = false;
  let time = 0;
  let pending = 0;
  return (elapsed: number) => {
    if (!started) {
      started = true;
      return { time, step: 0 };
    }
    const base = MathUtils.clamp(elapsed, 0, frameLimit);
    const catchUp = Math.min(pending, base / 2);
    const step = Math.min(finish - time, base + catchUp);
    pending = Math.min(frameLimit * 2, pending - catchUp + Math.max(0, elapsed - base));
    time += step;
    return { time, step };
  };
}

export function entranceProgress(time: number) {
  return {
    turn: MathUtils.clamp(time / turnDuration, 0, 1),
    course: MathUtils.clamp((time - courseStart) / courseDuration, 0, 1),
  };
}

export function captureViewportPose(
  root: Group,
  camera: PerspectiveCamera,
  viewport: HTMLElement,
  canvas: HTMLCanvasElement,
) {
  const bounds = viewport.getBoundingClientRect();
  const surface = canvas.getBoundingClientRect();
  function project(height: number) {
    const point = root.localToWorld(new Vector3(0, height, 0)).project(camera);
    return new Vector2(
      (bounds.left - surface.left + ((point.x + 1) * bounds.width) / 2) / surface.width,
      (bounds.top - surface.top + ((1 - point.y) * bounds.height) / 2) / surface.height,
    );
  }
  return {
    center: project(centerHeight),
    size: project(centerHeight * 2).sub(project(0)),
    rotation: camera.quaternion.clone().invert().multiply(root.quaternion),
  };
}

export type ViewportPose = ReturnType<typeof captureViewportPose>;

export function createEntranceBlend() {
  const localCenter = new Vector3(0, centerHeight, 0);
  const top = new Vector3();
  const bottom = new Vector3();
  const center = new Vector3();
  const offset = new Vector3();
  const rotation = new Quaternion();
  const reverse = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  const advance = createEntranceClock();

  return (root: Group, camera: PerspectiveCamera, pose: ViewportPose, delta: number) => {
    const { time, step } = advance(delta);
    const progress = { ...entranceProgress(time), step };
    if (time >= finish) return progress;
    const blend = MathUtils.smoothstep(time, 0, finish);
    camera.updateMatrixWorld();
    center.copy(localCenter).applyQuaternion(root.quaternion).add(root.position).project(camera);
    top
      .set(0, centerHeight * 2, 0)
      .applyQuaternion(root.quaternion)
      .add(root.position)
      .project(camera);
    bottom.copy(root.position).project(camera);
    const height = Math.hypot((top.x - bottom.x) * camera.aspect, top.y - bottom.y) / 2;
    const screenHeight = Math.hypot(pose.size.x * camera.aspect, pose.size.y);
    const ratio = 1 + (Math.min(3, screenHeight / Math.max(0.001, height)) - 1) * (1 - blend);
    center.x += (pose.center.x * 2 - 1 - center.x) * (1 - blend);
    center.y += (1 - pose.center.y * 2 - center.y) * (1 - blend);
    center.unproject(camera);
    rotation.copy(camera.quaternion).multiply(pose.rotation).multiply(reverse);
    root.quaternion.slerp(rotation, (1 - progress.turn) ** 3);
    root.scale.multiplyScalar(ratio);
    root.position
      .copy(center)
      .sub(offset.copy(localCenter).multiply(root.scale).applyQuaternion(root.quaternion));
    return progress;
  };
}
