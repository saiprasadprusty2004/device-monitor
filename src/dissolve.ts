// Sample just the visible glyphs. Filtering can reset immediately while this
// small, non-interactive overlay disperses from the clear button toward the left.
export function dissolve(input: HTMLInputElement, canvas: HTMLCanvasElement) {
  if (
    !input.value.trim() ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || !input.clientWidth) return;
  const width = (canvas.width = input.clientWidth);
  const height = (canvas.height = 36);
  const style = getComputedStyle(input);
  ctx.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
  ctx.textBaseline = "middle";
  const offset = input.scrollLeft;
  ctx.fillText(input.value, -offset, height / 2 + 1);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const end = Math.max(
    1,
    Math.min(width, ctx.measureText(input.value).width - offset),
  );
  const dust: {
    x: number;
    y: number;
    alpha: number;
    start: number;
    dx: number;
    dy: number;
    spark: boolean;
  }[] = [];
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    if (!alpha) continue;
    const x = (i / 4) % width;
    dust.push({
      x,
      y: Math.floor(i / 4 / width),
      alpha,
      start: (1 - x / end) * 0.42 + Math.random() * 0.16,
      dx: 3 + Math.random() * 21,
      dy: (Math.random() - 0.55) * 30,
      spark: Math.random() < 0.18,
    });
  }
  const ink = style.color;
  const accent = style.getPropertyValue("--orange");
  const start = performance.now();
  let frame: number;
  function stop() {
    cancelAnimationFrame(frame);
    canvas.hidden = true;
  }
  const paint = (now: number) => {
    const time = (now - start) / 520;
    if (time >= 1 || !canvas.isConnected) return stop();
    ctx.clearRect(0, 0, width, height);
    for (const p of dust) {
      const t = Math.max(0, (time - p.start) / 0.42);
      if (t >= 1) continue;
      ctx.fillStyle = t > 0.12 && p.spark ? accent : ink;
      ctx.globalAlpha = p.alpha * (1 - t * t);
      ctx.fillRect(p.x + p.dx * t * t, p.y + p.dy * t, 1, 1);
    }
    frame = requestAnimationFrame(paint);
  };
  canvas.hidden = false;
  paint(start);
  return stop;
}
