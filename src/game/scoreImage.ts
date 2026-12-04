function captureGameFrame(canvas: HTMLCanvasElement): HTMLCanvasElement | null {
  if (!canvas.width || !canvas.height) return null;
  const frame = document.createElement('canvas');
  const scale = Math.min(1, 1600 / Math.max(canvas.width, canvas.height));
  frame.width = Math.round(canvas.width * scale);
  frame.height = Math.round(canvas.height * scale);
  const context = frame.getContext('2d', { alpha: false });
  if (!context) return null;
  const backdrop = canvas.closest('.home-world')?.querySelector<HTMLCanvasElement>('.stage-field');
  if (backdrop?.width && backdrop.height) {
    context.drawImage(backdrop, 0, 0, frame.width, frame.height);
  }
  context.drawImage(canvas, 0, 0, frame.width, frame.height);
  return frame;
}

export function captureRenderedGameFrame(
  canvas: () => HTMLCanvasElement | null | undefined,
  receive: (frame: HTMLCanvasElement | null) => void,
) {
  queueMicrotask(() => {
    const source = canvas();
    receive(source ? captureGameFrame(source) : null);
  });
}

export async function createScoreImage(
  frame: HTMLCanvasElement,
  result: HTMLElement,
  cleared: number,
): Promise<File> {
  const [{ default: render }, { canvasRGB }] = await Promise.all([
    import('html2canvas'),
    import('stackblur-canvas'),
  ]);
  await document.fonts.ready;
  const scale = frame.width / result.clientWidth;
  const style = getComputedStyle(result);
  const overlay = await render(result, {
    backgroundColor: null,
    scale,
    logging: false,
    ignoreElements: (element) => element.matches('canvas, .runner-field, .runner-result-backdrop'),
    onclone: (_document, copy) => {
      copy.style.background = 'transparent';
      copy.querySelector('.runner-share-button')?.removeAttribute('disabled');
    },
  });

  const canvas = document.createElement('canvas');
  canvas.width = overlay.width;
  canvas.height = overlay.height;
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!context) throw new Error('画像を作成できませんでした。');

  context.drawImage(frame, 0, 0, canvas.width, canvas.height);
  const blur = parseFloat(style.getPropertyValue('--runner-result-blur')) * scale;
  // Match the variance of the CSS Gaussian blur with StackBlur's triangular kernel.
  const blurRadius = Math.round(Math.sqrt(1 + 6 * blur ** 2) - 1);
  canvasRGB(canvas, 0, 0, canvas.width, canvas.height, blurRadius);
  context.fillStyle = style.getPropertyValue('--runner-result-tint');
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(overlay, 0, 0);

  const image = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('画像を作成できませんでした。'));
    }, 'image/png');
  });
  return new File([image], `frocache-${cleared}.png`, { type: image.type });
}
