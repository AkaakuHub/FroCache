import {
  type Object3D,
  PCFShadowMap,
  type PerspectiveCamera,
  type Scene,
  Vector2,
  Vector4,
  type WebGLRenderer,
} from 'three';
import { inSpace } from './course';
import { createRun, game, type Run } from './runner';

export type PrepareFrame = <T>(draw: () => T, signal: AbortSignal) => Promise<T>;

export async function warmCourse(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  textures: Promise<unknown>,
  canRender: () => boolean,
  draw: (run: Run) => void,
) {
  const preview = createRun(1);
  draw(preview);
  await new Promise(requestAnimationFrame);
  if (!canRender()) return;
  const shadows = renderer.shadowMap.enabled;
  let compiled: ReturnType<WebGLRenderer['compileAsync']>;
  renderer.shadowMap.enabled = true;
  try {
    compiled = renderer.compileAsync(scene, camera);
  } finally {
    renderer.shadowMap.enabled = shadows;
  }
  await Promise.all([compiled, textures]);
  const ring = game.rows.findIndex(({ at }) => inSpace(at));
  for (const gate of [-1, ring]) {
    await new Promise(requestAnimationFrame);
    if (!canRender()) throw new Error('ゲームの描画コンテキストを利用できません。');
    preview.elapsed = gate < 0 ? 0 : game.rows[gate].at + 0.06;
    preview.next = gate + 1;
    draw(preview);
    warmCourseFrame(renderer, scene, camera);
  }
}

export function warmCourseFrame(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  surface?: 'settled' | 'entering' | 'shadow',
) {
  const viewport = renderer.getViewport(new Vector4());
  const scissor = renderer.getScissor(new Vector4());
  const clipped = renderer.getScissorTest();
  const shadowEnabled = renderer.shadowMap.enabled;
  const shadowAutoUpdate = renderer.shadowMap.autoUpdate;
  const shadowType = renderer.shadowMap.type;
  const clears = renderer.autoClear;
  try {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = surface !== 'entering';
    renderer.shadowMap.type = PCFShadowMap;
    renderer.autoClear = false;
    if (surface && surface !== 'shadow') {
      const { x, y } = renderer.getSize(new Vector2());
      renderer.setViewport(0, 0, x, y);
      renderer.setScissorTest(false);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.clear();
    } else {
      // Keep speculative shader warmup outside the home stage.
      renderer.setViewport(-64, -46, 128, 128);
      const size = surface === 'shadow' ? 0 : 1;
      renderer.setScissor(0, 0, size, size);
      renderer.setScissorTest(true);
      renderer.render(scene, camera);
    }
  } finally {
    renderer.setViewport(viewport);
    renderer.setScissor(scissor);
    renderer.setScissorTest(clipped);
    renderer.autoClear = clears;
    renderer.shadowMap.enabled = shadowEnabled;
    renderer.shadowMap.autoUpdate = shadowAutoUpdate;
    renderer.shadowMap.type = shadowType;
  }
}

function nextWarmFrame(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const frame = requestAnimationFrame(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    });
    const cancel = () => {
      cancelAnimationFrame(frame);
      reject(signal.reason);
    };
    signal.addEventListener('abort', cancel, { once: true });
  });
}

export function createEntranceWarmup(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
) {
  const preparedAvatars = new WeakSet<Object3D>();
  return async (
    avatar: Object3D,
    prepareFrame: PrepareFrame,
    signal: AbortSignal,
    draw: (progress: number, render: VoidFunction) => void,
  ) => {
    const gl = renderer.getContext();
    if (!(gl instanceof WebGL2RenderingContext)) throw new Error('WebGL2を利用できません。');
    const reentry = preparedAvatars.has(avatar);
    function prepare(progress: number, surface: 'settled' | 'entering' | 'shadow') {
      draw(progress, () => warmCourseFrame(renderer, scene, camera, surface));
    }
    if (!reentry) {
      await prepareFrame(() => prepare(1, 'settled'), signal);
      await prepareFrame(() => prepare(0.14, 'entering'), signal);
    }
    const fence = await prepareFrame(() => {
      prepare(reentry ? 1 : 0.7, reentry ? 'shadow' : 'entering');
      // The fence covers the queued course draws and precedes the home redraw.
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) throw new Error('ゲームの描画を完了できませんでした。');
      return sync;
    }, signal);
    await waitForCourseFrame(gl, fence, signal);
    preparedAvatars.add(avatar);
  };
}

async function waitForCourseFrame(
  gl: WebGL2RenderingContext,
  fence: WebGLSync,
  signal: AbortSignal,
) {
  gl.flush();
  try {
    for (;;) {
      const status = gl.clientWaitSync(fence, 0, 0);
      if (status === gl.WAIT_FAILED) throw new Error('ゲームの描画を完了できませんでした。');
      if (status !== gl.TIMEOUT_EXPIRED) return;
      await nextWarmFrame(signal);
    }
  } finally {
    gl.deleteSync(fence);
  }
}
