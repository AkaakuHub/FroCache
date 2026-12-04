export function homeViewport(host: DOMRectReadOnly, canvas: DOMRectReadOnly) {
  if (!canvas.width || !canvas.height || !host.width || !host.height) return;
  return {
    x: (host.left - canvas.left) / canvas.width,
    y: (host.top - canvas.top) / canvas.height,
    width: host.width / canvas.width,
    height: host.height / canvas.height,
    aspect: host.width / host.height,
  };
}
