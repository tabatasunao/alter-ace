/** Small drawing helpers shared by layers and painters. None of them allocate. */

/** Corner directions of a bracket box, clockwise from top left. */
const CORNERS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

/**
 * Adds four corner brackets around (x, y) to the current path: each corner sits `r` out on both
 * axes, with arms `arm` long along the box's edges. The caller begins the path and strokes it.
 */
export function cornerBrackets(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, arm: number): void {
  for (const [sx, sy] of CORNERS) {
    const cx = x + sx * r;
    const cy = y + sy * r;
    ctx.moveTo(cx - sx * arm, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy - sy * arm);
  }
}

/** Strokes one straight line at `width` in `style` and opacity `alpha` (left set on the context). */
export function strokeLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  style: string,
  alpha: number,
): void {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/** Strokes one circular arc at `width` in `style` and opacity `alpha` (left set on the context). */
export function strokeArc(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  a0: number,
  a1: number,
  width: number,
  style: string,
  alpha: number,
): void {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, r, a0, a1);
  ctx.stroke();
}
