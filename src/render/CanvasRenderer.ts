import type { Viewport } from '../sim/scenarios';
import type { World } from '../sim/World';
import { shakeOffset } from './impactView';
import { PREVIEW_FLASH, type ScreenLayer, type WorldLayer } from './layers';
import type { Palette } from './palette';

/** Shake and flash strength when the viewer asked for reduced motion. */
const REDUCED_MOTION = 0.3;
/** The options' preview: a shake (CSS pixels) and a flash, fading over this many milliseconds. */
const PREVIEW = { shake: 12, ms: 450 };
/** The viewport before the canvas has a layout size. */
const FALLBACK_VIEWPORT: Viewport = Object.freeze({ width: 1200, height: 800 });
/** Highest backing-store pixel ratio (sharper costs fill rate on high-density screens). */
const MAX_PIXEL_RATIO = 2;

/**
 * Draws a World onto the battlefield canvas by running its layers in order.
 * New visuals are new layers; this class doesn't change.
 *
 * The canvas size is read only when it changes (a ResizeObserver, and a media query for the pixel
 * ratio, which changes without a resize when the window moves to another screen or the page is
 * zoomed), so drawing never forces a layout.
 */
export class CanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private dpr = 1;
  /** Canvas size in CSS pixels, as of the last resize (0 before layout). */
  private cssWidth = 0;
  private cssHeight = 0;
  private view: Viewport = FALLBACK_VIEWPORT;
  private motion = 1;
  private feel = { shake: 1, flash: 1 };
  private previewAt = -Infinity;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private palette: Palette,
    private readonly worldLayers: readonly WorldLayer[],
    private readonly screenLayers: readonly ScreenLayer[],
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    this.watchPixelRatio();
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (reduce) {
      const apply = () => {
        this.motion = reduce.matches ? REDUCED_MOTION : 1;
      };
      apply();
      reduce.addEventListener?.('change', apply);
    }
  }

  /** Swaps the colors and fonts (the CJK font follows the interface language). */
  setPalette(palette: Palette): void {
    this.palette = palette;
  }

  /** The player's shake and flash strength (0–1 each). */
  setFeel(feel: { shake: number; flash: number }): void {
    this.feel = { ...feel };
  }

  /** A sample shake and flash at the current strength, so the options show what they change. */
  previewFeel(): void {
    this.previewAt = performance.now();
  }

  /** Canvas size in CSS pixels (with fallbacks before layout), as of the last resize. */
  get viewport(): Viewport {
    return this.view;
  }

  get pixelRatio(): number {
    return this.dpr;
  }

  private resize(): void {
    const { canvas } = this;
    this.dpr = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
    this.cssWidth = canvas.clientWidth;
    this.cssHeight = canvas.clientHeight;
    this.view = Object.freeze({ width: this.cssWidth || FALLBACK_VIEWPORT.width, height: this.cssHeight || FALLBACK_VIEWPORT.height });
    canvas.width = Math.max(1, Math.round(this.cssWidth * this.dpr));
    canvas.height = Math.max(1, Math.round(this.cssHeight * this.dpr));
  }

  /** Resizes when the device pixel ratio changes; each change arms a query for the new ratio. */
  private watchPixelRatio(): void {
    const query = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    query?.addEventListener?.(
      'change',
      () => {
        this.resize();
        this.watchPixelRatio();
      },
      { once: true },
    );
  }

  render(world: World | null): void {
    const { ctx, dpr, palette } = this;
    const vw = this.cssWidth;
    const vh = this.cssHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = palette.field;
    ctx.fillRect(0, 0, vw, vh);
    if (!world) return;

    const { x, y, zoom: z } = world.camera;
    const preview = Math.max(0, 1 - (performance.now() - this.previewAt) / PREVIEW.ms);
    const shakeScale = this.feel.shake * this.motion;
    const flashScale = this.feel.flash * this.motion;
    const impact = preview > 0 ? { ...world.impact, shake: Math.max(world.impact.shake, PREVIEW.shake * preview) } : world.impact;
    const shake = shakeOffset(impact, z, shakeScale);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (vw / 2 - x * z + shake.x), dpr * (vh / 2 - y * z + shake.y));
    const view = { x0: x - vw / 2 / z, x1: x + vw / 2 / z, y0: y - vh / 2 / z, y1: y + vh / 2 / z, zoom: z };
    for (const layer of this.worldLayers) layer.draw({ ctx, world, palette, view });

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const frame = { ctx, world, palette, view, width: vw, height: vh, flash: flashScale, previewFlash: PREVIEW_FLASH * preview };
    for (const layer of this.screenLayers) layer.draw(frame);
  }
}
