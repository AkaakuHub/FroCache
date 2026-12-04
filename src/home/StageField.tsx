import { useEffect, useRef } from 'react';

const ink = '#161616';
const paper = '#f4f2eb';
const amber = '#ffcb46';

function drawDots(ctx: CanvasRenderingContext2D, width: number, height: number, dark: boolean) {
  const step = Math.max(6, Math.min(width, height) / 100);
  ctx.fillStyle = dark ? '#eeece8' : '#191919';
  ctx.beginPath();
  for (let row = 0; row * step < height; row++) {
    const y = row * step;
    for (let x = 0; x < width; x += step) {
      const offset = x + (row % 2) * step * 0.4;
      const fade = dark
        ? Math.max(0, (x / width + y / height - 0.83) * 0.57)
        : Math.max(0, 0.73 - x / width - (y / height) * 0.95) * 1.7;
      const radius = Math.min(0.37, fade * 0.45) * step;
      if (radius < 0.45) continue;
      ctx.moveTo(offset + radius, y);
      ctx.arc(offset, y, radius, 0, Math.PI * 2);
    }
  }
  ctx.globalAlpha = dark ? 0.17 : 0.4;
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawStage(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const portrait = height >= width;
  const x = width * (portrait ? 0.5 : 0.55);
  const y = height * (portrait ? 0.48 : 0.46);
  const radius = Math.min(width * (portrait ? 0.44 : 0.3), height * 0.36);
  const sweep = portrait ? 0.72 : 0.78;

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);
  drawDots(ctx, width, height, false);

  ctx.beginPath();
  ctx.moveTo(0, height * 0.87);
  ctx.bezierCurveTo(
    width * 0.34,
    height * 0.98,
    width * 0.79,
    height * sweep,
    width,
    height * (portrait ? 0.53 : 0.1),
  );
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.save();
  ctx.clip();
  drawDots(ctx, width, height, true);
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.17);
  ctx.scale(1, 0.88);
  const disk = ctx.createLinearGradient(-radius, -radius, radius, radius);
  disk.addColorStop(0, '#fffdf5');
  disk.addColorStop(0.58, '#e1ded5');
  disk.addColorStop(1, '#a8a7a1');
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = disk;
  ctx.fill();

  ctx.strokeStyle = '#111111';
  ctx.lineWidth = Math.max(3, radius * 0.03);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.08, 0.04, Math.PI * 1.4);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.9, Math.PI * 1.4, Math.PI * 3.3, true);
  ctx.stroke();

  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(5, radius * 0.035);
  ctx.strokeStyle = amber;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.08, Math.PI * 1.59, Math.PI * 1.88);
  ctx.stroke();

  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#24242464';
  ctx.setLineDash([2, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.82, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function StageField() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d', { alpha: false });
    if (!element || !ctx) return;

    const observer = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = element;
      if (!clientWidth || !clientHeight) return;
      const ratio = Math.min(devicePixelRatio, 1.5);
      element.width = Math.round(clientWidth * ratio);
      element.height = Math.round(clientHeight * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawStage(ctx, clientWidth, clientHeight);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return <canvas ref={canvas} className="stage-field" inert />;
}
