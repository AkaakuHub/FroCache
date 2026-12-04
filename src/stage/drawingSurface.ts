import type { WebGLRenderer } from 'three';

export function resizeDrawingSurface(renderer: WebGLRenderer, width: number, height: number) {
  const pixelRatio = Math.min(
    devicePixelRatio,
    renderer.capabilities.maxTextureSize / Math.max(width, height),
  );
  const canvas = renderer.domElement;
  if (
    canvas.width !== Math.floor(width * pixelRatio) ||
    canvas.height !== Math.floor(height * pixelRatio) ||
    renderer.getPixelRatio() !== pixelRatio
  ) {
    renderer.setDrawingBufferSize(width, height, pixelRatio);
  }
}
