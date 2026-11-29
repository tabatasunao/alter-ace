import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { paletteFromTokens, type Palette } from '../src/render/palette';

/** The drawing state a layer or painter must leave as it found it (the canvas defaults). */
export const DEFAULT_STATE = {
  globalAlpha: 1,
  globalCompositeOperation: 'source-over',
  lineCap: 'butt',
  lineDash: '',
  lineDashOffset: 0,
  textAlign: 'start',
  textBaseline: 'alphabetic',
} as const;

/** Calls that put pixels on the canvas. */
const DRAW_CALLS = new Set(['fill', 'stroke', 'fillRect', 'strokeRect', 'clearRect', 'fillText', 'strokeText', 'drawImage']);

export interface TextCall {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly textBaseline: string;
  readonly textAlign: string;
}

class DOMExceptionLike extends Error {
  constructor(
    message: string,
    readonly name: string,
  ) {
    super(message);
  }
}

/**
 * A recording stand-in for CanvasRenderingContext2D, for tests without a DOM. It keeps the drawing
 * state (with save/restore), counts draw calls, records text, and throws where browsers throw: a
 * negative radius in arc/ellipse/createRadialGradient (IndexSizeError) and non-finite gradient
 * arguments (TypeError). Path calls with non-finite numbers, which browsers silently skip, are counted.
 */
export class MockContext {
  globalAlpha = 1;
  globalCompositeOperation = 'source-over';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  lineDashOffset = 0;
  textAlign = 'start';
  textBaseline = 'alphabetic';
  font = '10px sans-serif';
  fillStyle: unknown = '#000000';
  strokeStyle: unknown = '#000000';
  private lineDash: number[] = [];
  private stack: Record<string, unknown>[] = [];

  /** Draw calls by name. */
  readonly calls = new Map<string, number>();
  readonly texts: TextCall[] = [];
  /** Path or draw calls that got a NaN or infinite number. */
  nonFinite = 0;

  constructor(readonly canvas: { width: number; height: number } = { width: 1280, height: 720 }) {}

  get drawCalls(): number {
    let n = 0;
    for (const [name, count] of this.calls) if (DRAW_CALLS.has(name)) n += count;
    return n;
  }

  /** The state that must be back at its default after drawing. */
  state(): Record<keyof typeof DEFAULT_STATE, string | number> {
    return {
      globalAlpha: this.globalAlpha,
      globalCompositeOperation: this.globalCompositeOperation,
      lineCap: this.lineCap,
      lineDash: this.lineDash.join(','),
      lineDashOffset: this.lineDashOffset,
      textAlign: this.textAlign,
      textBaseline: this.textBaseline,
    };
  }

  resetCounts(): void {
    this.calls.clear();
    this.texts.length = 0;
    this.nonFinite = 0;
  }

  private note(name: string, args: readonly unknown[]): void {
    this.calls.set(name, (this.calls.get(name) ?? 0) + 1);
    for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) this.nonFinite++;
  }

  save(): void {
    this.stack.push({
      globalAlpha: this.globalAlpha,
      globalCompositeOperation: this.globalCompositeOperation,
      lineWidth: this.lineWidth,
      lineCap: this.lineCap,
      lineJoin: this.lineJoin,
      lineDashOffset: this.lineDashOffset,
      textAlign: this.textAlign,
      textBaseline: this.textBaseline,
      font: this.font,
      fillStyle: this.fillStyle,
      strokeStyle: this.strokeStyle,
      lineDash: [...this.lineDash],
    });
  }

  restore(): void {
    const s = this.stack.pop();
    if (s) Object.assign(this, s);
  }

  setLineDash(segments: number[]): void {
    this.note('setLineDash', segments);
    this.lineDash = [...segments];
  }

  getLineDash(): number[] {
    return [...this.lineDash];
  }

  setTransform(...args: number[]): void {
    this.note('setTransform', args);
  }
  translate(...args: number[]): void {
    this.note('translate', args);
  }
  rotate(...args: number[]): void {
    this.note('rotate', args);
  }
  scale(...args: number[]): void {
    this.note('scale', args);
  }
  beginPath(): void {
    this.note('beginPath', []);
  }
  closePath(): void {
    this.note('closePath', []);
  }
  moveTo(...args: number[]): void {
    this.note('moveTo', args);
  }
  lineTo(...args: number[]): void {
    this.note('lineTo', args);
  }
  rect(...args: number[]): void {
    this.note('rect', args);
  }
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean): void {
    this.note('arc', [x, y, r, a0, a1]);
    if (r < 0) throw new DOMExceptionLike(`The radius provided (${r}) is negative.`, 'IndexSizeError');
    void ccw;
  }
  ellipse(x: number, y: number, rx: number, ry: number, ...rest: number[]): void {
    this.note('ellipse', [x, y, rx, ry, ...rest]);
    if (rx < 0 || ry < 0) throw new DOMExceptionLike('The radius provided is negative.', 'IndexSizeError');
  }
  fill(): void {
    this.note('fill', []);
  }
  stroke(): void {
    this.note('stroke', []);
  }
  fillRect(...args: number[]): void {
    this.note('fillRect', args);
  }
  strokeRect(...args: number[]): void {
    this.note('strokeRect', args);
  }
  clearRect(...args: number[]): void {
    this.note('clearRect', args);
  }
  drawImage(_image: unknown, ...args: number[]): void {
    this.note('drawImage', args);
  }
  fillText(text: string, x: number, y: number): void {
    this.note('fillText', [x, y]);
    this.texts.push({ text, x, y, textBaseline: this.textBaseline, textAlign: this.textAlign });
  }
  strokeText(_text: string, x: number, y: number): void {
    this.note('strokeText', [x, y]);
  }
  measureText(text: string): { width: number } {
    return { width: text.length * 6 };
  }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): { addColorStop(o: number, c: string): void } {
    const args = [x0, y0, r0, x1, y1, r1];
    this.note('createRadialGradient', args);
    if (args.some((a) => !Number.isFinite(a))) throw new TypeError('createRadialGradient: non-finite argument');
    if (r0 < 0 || r1 < 0) throw new DOMExceptionLike('The radius provided is negative.', 'IndexSizeError');
    return { addColorStop() {} };
  }
  createLinearGradient(...args: number[]): { addColorStop(o: number, c: string): void } {
    this.note('createLinearGradient', args);
    return { addColorStop() {} };
  }

  /** As a CanvasRenderingContext2D, for the code under test. */
  get asContext(): CanvasRenderingContext2D {
    return this as unknown as CanvasRenderingContext2D;
  }
}

/** The palette from the color tokens in src/style.css (`:root`), as readPalette reads them in the browser. */
export function stylePalette(): Palette {
  const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8');
  const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  const tokens = new Map<string, string>();
  for (const m of root.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens.set(m[1]!, m[2]!.trim());
  return paletteFromTokens((name) => tokens.get(name) ?? '');
}

/**
 * Stands in for `document` while a test draws: UnitLayer makes its glow sprite on a canvas from
 * document.createElement. Returns a function that removes the stub.
 */
export function stubDocument(): () => void {
  const g = globalThis as { document?: unknown };
  const had = 'document' in g;
  const previous = g.document;
  g.document = {
    createElement: () => {
      const canvas = { width: 0, height: 0, getContext: () => new MockContext(canvas) };
      return canvas;
    },
  };
  return () => {
    if (had) g.document = previous;
    else delete g.document;
  };
}
