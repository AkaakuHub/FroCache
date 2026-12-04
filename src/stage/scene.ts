import type { AnimationClip, Object3D } from 'three';
import { AnimationMixer, Group, PerspectiveCamera, Quaternion, Scene, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import layout from '../../unity/Assets/FroCache/Resources/HomeStage.json';
import { disposeMeshes, fitAvatar } from './avatarGeometry';
import { resizeDrawingSurface } from './drawingSurface';
import { createHairContact } from './hairContact';
import { homeViewport } from './homeViewport';
import { setAvatarLight } from './materials';
import { captureViewportPose } from './viewportPose';
import { courseLayer, homeLayer, setAvatarLayer } from './world';

export function createStage(host: HTMLDivElement) {
  const renderer = new WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(layout.landscapeFov, 1, 0.1, 40);
  camera.layers.set(homeLayer);
  camera.position.fromArray(layout.camera);
  const controls = new OrbitControls(camera, host);
  controls.target.fromArray(layout.target);
  controls.dampingFactor = layout.orbitDamping;
  controls.rotateSpeed = layout.orbitDegreesPerDragHeight / 360;
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 4.8;
  controls.maxDistance = 13.5;
  controls.maxPolarAngle = Math.PI * 0.51;
  controls.update();

  const model = new Group();
  const preparations = new Map<VoidFunction, (reason: unknown) => void>();
  const turntable = new Group();
  const rotationBeforeFitting = new Quaternion();
  turntable.add(model);
  scene.add(turntable);
  let object: Object3D | undefined;
  let mixer: AnimationMixer | undefined;
  let hair: ReturnType<typeof createHairContact> | undefined;
  let clip: AnimationClip | undefined;
  let homeClip: AnimationClip | undefined;
  let dirty = true;
  let parked = false;
  const invalidate = () => {
    dirty = true;
  };
  controls.addEventListener('change', invalidate);

  function setModel(next: Object3D | undefined) {
    if (object === next) return;
    if (object) {
      hair?.restore();
      mixer?.stopAllAction();
      mixer?.uncacheRoot(object);
      model.remove(object);
      disposeMeshes(object);
    }
    object = next;
    clip = undefined;
    mixer = undefined;
    hair = undefined;
    invalidate();
    if (!next) return;
    setAvatarLayer(next, homeLayer);
    rotationBeforeFitting.copy(turntable.quaternion);
    turntable.quaternion.identity();
    fitAvatar(model, next);
    turntable.quaternion.copy(rotationBeforeFitting);
    hair = createHairContact(next);
    mixer = new AnimationMixer(next);
  }

  function setClip(next: AnimationClip | undefined) {
    if (!mixer || clip === next) return;
    const prior = clip && mixer.existingAction(clip);
    clip = next;
    invalidate();
    if (clip) {
      hair?.restore();
      const action = mixer.clipAction(clip).reset().play();
      if (prior) action.crossFadeFrom(prior, 0.18, false);
      mixer.update(0);
    } else {
      mixer.stopAllAction();
    }
  }

  function size() {
    if (parked) return;
    const surface = renderer.domElement.getBoundingClientRect();
    const view = homeViewport(host.getBoundingClientRect(), surface);
    if (!view) return;
    camera.aspect = view.aspect;
    camera.fov = view.aspect < 1 ? layout.portraitFov : layout.landscapeFov;
    camera.updateProjectionMatrix();
    resizeDrawingSurface(renderer, surface.width, surface.height);
    const x = view.x * surface.width;
    const y = (1 - view.y - view.height) * surface.height;
    const width = view.width * surface.width;
    const height = view.height * surface.height;
    renderer.setViewport(x, y, width, height);
    renderer.setScissor(x, y, width, height);
    renderer.setScissorTest(true);
    invalidate();
  }
  const resize = new ResizeObserver(size);
  resize.observe(host);
  resize.observe(renderer.domElement);
  window.addEventListener('resize', size);
  let previous = performance.now();
  function prepareFrame<T>(draw: () => T, signal: AbortSignal) {
    return new Promise<T>((resolve, reject) => {
      signal.throwIfAborted();
      function remove() {
        preparations.delete(prepare);
        signal.removeEventListener('abort', abort);
      }
      function cancel(reason: unknown) {
        remove();
        reject(reason);
      }
      function abort() {
        cancel(signal.reason);
      }
      function prepare() {
        remove();
        try {
          resolve(draw());
        } catch (error) {
          reject(error);
        }
      }
      preparations.set(prepare, cancel);
      signal.addEventListener('abort', abort, { once: true });
    });
  }
  function render(now: number) {
    if (parked) return;
    const delta = Math.min(layout.maxFrameSeconds, (now - previous) / 1000);
    previous = now;
    if (object)
      turntable.rotation.y =
        (turntable.rotation.y + delta * layout.idleYawRadiansPerSecond) % (Math.PI * 2);
    if (clip) {
      hair?.restore();
      mixer?.update(delta);
      hair?.solve();
    }
    controls.update();
    if (preparations.size) preparations.keys().next().value?.();
    if (!object && !dirty) return;
    dirty = false;
    renderer.render(scene, camera);
  }

  renderer.domElement.dataset.surface = 'avatar';
  renderer.setAnimationLoop(render);
  return {
    renderer,
    scene,
    prepareFrame,
    placement: { position: model.position, scale: model.scale },
    setModel,
    setClip,
    prepareRunning(next: AnimationClip | undefined) {
      if (next) mixer?.clipAction(next);
    },
    handoff(running: AnimationClip | undefined) {
      if (!object || !mixer || !hair || parked) return null;
      homeClip = clip;
      setClip(running);
      parked = true;
      controls.enabled = false;
      hair?.restore();
      model.remove(object);
      setAvatarLayer(object, courseLayer);
      return {
        renderer,
        scene,
        position: model.position,
        scale: model.scale,
        pose: captureViewportPose(turntable, camera, host, renderer.domElement),
        mixer,
        hair,
        clip,
        restore() {
          if (!parked || !object) return;
          setAvatarLayer(object, homeLayer);
          model.add(object);
          parked = false;
          clip = undefined;
          setClip(homeClip);
          controls.enabled = true;
          renderer.shadowMap.enabled = false;
          setAvatarLight();
          renderer.setClearColor(0, 0);
          renderer.setScissorTest(false);
          renderer.clear();
          size();
          previous = performance.now();
          renderer.setAnimationLoop(render);
        },
      };
    },
    dispose() {
      for (const cancel of preparations.values())
        cancel(new Error('ステージの描画を終了しました。'));
      resize.disconnect();
      window.removeEventListener('resize', size);
      renderer.setAnimationLoop(null);
      setModel(undefined);
      controls.removeEventListener('change', invalidate);
      controls.dispose();
      renderer.domElement.dataset.retiring = 'true';
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

export type StageHandoff = NonNullable<ReturnType<ReturnType<typeof createStage>['handoff']>> & {
  entranceTarget?: HTMLElement | null;
};
export type StagePlacement = Pick<StageHandoff, 'position' | 'scale'>;
