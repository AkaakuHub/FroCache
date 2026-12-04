type Player = {
  SendMessage: (object: string, method: string, argument?: string) => void;
  Quit: () => Promise<void>;
};
type Config = {
  dataUrl: string;
  frameworkUrl: string;
  codeUrl: string;
  streamingAssetsUrl: string;
  companyName: string;
  productName: string;
  productVersion: string;
  webglContextAttributes: WebGLContextAttributes;
};

declare global {
  interface Window {
    createUnityInstance?: (
      canvas: HTMLCanvasElement,
      config: Config,
      progress: (value: number) => void,
    ) => Promise<Player>;
  }
}

const build = '/unity/Build/sd-kohaku';
const revision = '?v=runner-4';
const attributes: WebGLContextAttributes = {
  alpha: true,
  antialias: false,
  depth: true,
  premultipliedAlpha: true,
  stencil: true,
};

export async function startPlayer(canvas: HTMLCanvasElement, progress: (value: number) => void) {
  const gl = canvas.getContext('webgl2', attributes);
  if (!gl) throw new Error('Unityの描画にWebGL 2が必要です。');
  const bindFramebuffer = gl.bindFramebuffer.bind(gl);
  const deleteFramebuffer = gl.deleteFramebuffer.bind(gl);
  const colorMask = gl.colorMask.bind(gl);
  const clear = gl.clear.bind(gl);
  let drawFramebuffer: WebGLFramebuffer | null = null;
  let alphaOnly = false;
  gl.bindFramebuffer = (target, framebuffer) => {
    bindFramebuffer(target, framebuffer);
    if (target === gl.FRAMEBUFFER || target === gl.DRAW_FRAMEBUFFER)
      drawFramebuffer = framebuffer ?? null;
  };
  gl.deleteFramebuffer = (framebuffer) => {
    deleteFramebuffer(framebuffer);
    if (framebuffer === drawFramebuffer) drawFramebuffer = null;
  };
  gl.colorMask = (red, green, blue, alpha) => {
    colorMask(red, green, blue, alpha);
    alphaOnly = alpha && !red && !green && !blue;
  };
  canvas.addEventListener('webglcontextrestored', () => {
    drawFramebuffer = null;
    alphaOnly = false;
  });
  gl.clear = (mask) => {
    // Preserve Unity’s transparent canvas without querying GPU state after drawing.
    if (mask === gl.COLOR_BUFFER_BIT && drawFramebuffer === null && alphaOnly) return;
    clear(mask);
  };

  const loader = document.createElement('script');
  loader.src = `${build}.loader.js${revision}`;
  try {
    await new Promise<void>((resolve, reject) => {
      loader.onload = () => resolve();
      loader.onerror = () => reject(new Error('Unityのビルドを取得できませんでした。'));
      document.head.append(loader);
    });
    if (!window.createUnityInstance) throw new Error('Unityのローダーを初期化できませんでした。');
    return await window.createUnityInstance(
      canvas,
      {
        dataUrl: `${build}.data${revision}`,
        frameworkUrl: `${build}.framework.js${revision}`,
        codeUrl: `${build}.wasm${revision}`,
        streamingAssetsUrl: '/unity/StreamingAssets',
        companyName: 'FroCache',
        productName: 'FroCache / Unity',
        productVersion: '1.0',
        webglContextAttributes: attributes,
      },
      progress,
    );
  } finally {
    loader.remove();
  }
}
