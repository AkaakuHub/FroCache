import {
  MathUtils,
  PCFShadowMap,
  type PerspectiveCamera,
  type Vector2,
  WebGLRenderer,
} from 'three';
import { resizeDrawingSurface } from '../stage/drawingSurface';
import type { StageHandoff } from '../stage/scene';
import { game } from './runner';

export function sizeCourseCamera(camera: PerspectiveCamera, width: number, height: number) {
  camera.aspect = width / height;
  camera.fov = MathUtils.radToDeg(
    2 *
      Math.atan(
        Math.tan(MathUtils.degToRad(game.cameraFov / 2)) * Math.max(1, 1.09 / camera.aspect),
      ),
  );
  camera.updateProjectionMatrix();
}

export function sizeCourse(
  renderer: WebGLRenderer,
  camera: PerspectiveCamera,
  backdropViewport: Vector2,
) {
  const { width, height } = renderer.domElement.getBoundingClientRect();
  if (!width || !height) return false;
  backdropViewport.set(width, height);
  sizeCourseCamera(camera, width, height);
  resizeDrawingSurface(renderer, width, height);
  renderer.setViewport(0, 0, width, height);
  return true;
}

export function attachCourseRenderer(renderer: WebGLRenderer, host: HTMLElement, shared: boolean) {
  const canvas = renderer.domElement;
  canvas.dataset.surface = 'runner';
  canvas.setAttribute('aria-hidden', 'true');
  if (!shared) host.append(canvas);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setScissorTest(false);
}

export function drawCourseFrame(renderer: WebGLRenderer, hasBackdrop: boolean, draw: VoidFunction) {
  const clearColor = renderer.autoClearColor;
  // The backdrop and opaque geometry write the entire color buffer, even while the sky fades in.
  renderer.autoClearColor = !hasBackdrop;
  try {
    draw();
  } finally {
    renderer.autoClearColor = clearColor;
  }
}

export function publishCourseProgress(
  target: HTMLElement | null | undefined,
  progress: { course: number; turn: number },
) {
  if (progress.course >= 0.72 && !target?.classList.contains('course-covers-home'))
    target?.classList.add('course-covers-home');
  target?.style.setProperty('--home-turn', String(progress.turn));
  target?.style.setProperty('--entrance-progress', String(progress.course));
}

export function createCourseRenderer() {
  return new WebGLRenderer({ antialias: false });
}

export function releaseCourseRenderer(
  renderer: WebGLRenderer,
  shared: boolean,
  handoff?: StageHandoff,
) {
  if (handoff) {
    renderer.domElement.dataset.surface = 'avatar';
    renderer.shadowMap.autoUpdate = true;
    handoff.restore();
  } else if (!shared) {
    renderer.domElement.dataset.retiring = 'true';
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }
}
