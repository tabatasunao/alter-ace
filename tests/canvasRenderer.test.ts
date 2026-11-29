import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CanvasRenderer } from '../src/render/CanvasRenderer';
import { battle, loadTestCatalog } from './helpers';
import { MockContext, stylePalette } from './mockCanvas';

/** A canvas whose layout size reads are counted (each one would force a layout in a browser). */
class FakeCanvas {
  width = 0;
  height = 0;
  reads = 0;
  readonly ctx = new MockContext(this);
  constructor(
    private w: number,
    private h: number,
  ) {}
  get clientWidth(): number {
    this.reads++;
    return this.w;
  }
  get clientHeight(): number {
    this.reads++;
    return this.h;
  }
  setLayout(w: number, h: number): void {
    this.w = w;
    this.h = h;
  }
  getContext(): MockContext {
    return this.ctx;
  }
}

interface FakeQuery {
  readonly media: string;
  listener: (() => void) | null;
}

const g = globalThis as Record<string, unknown>;
let observers: (() => void)[];
let queries: FakeQuery[];
let saved: Record<string, unknown>;

beforeEach(() => {
  observers = [];
  queries = [];
  saved = { window: g.window, ResizeObserver: g.ResizeObserver };
  g.ResizeObserver = class {
    constructor(private readonly callback: () => void) {}
    observe(): void {
      observers.push(this.callback);
    }
  };
  g.window = {
    devicePixelRatio: 1,
    matchMedia: (media: string) => {
      const q: FakeQuery = { media, listener: null };
      queries.push(q);
      return {
        matches: false,
        addEventListener: (_type: string, fn: () => void) => {
          q.listener = fn;
        },
      };
    },
  };
});

afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete g[k];
    else g[k] = v;
  }
});

function renderer(canvas: FakeCanvas): CanvasRenderer {
  return new CanvasRenderer(canvas as unknown as HTMLCanvasElement, stylePalette(), [], []);
}

describe('CanvasRenderer', () => {
  it('reads the canvas size only on resize, not while drawing or when asked for the viewport', () => {
    const canvas = new FakeCanvas(1280, 720);
    const r = renderer(canvas);
    const world = battle(loadTestCatalog(), 1);
    const reads = canvas.reads;
    for (let i = 0; i < 10; i++) {
      r.render(world);
      expect(r.viewport).toEqual({ width: 1280, height: 720 });
    }
    expect(canvas.reads).toBe(reads);

    canvas.setLayout(800, 600);
    for (const fire of observers) fire();
    expect(r.viewport).toEqual({ width: 800, height: 600 });
    expect([canvas.width, canvas.height]).toEqual([800, 600]);
  });

  it('falls back to 1200×800 before the canvas has a layout size', () => {
    const r = renderer(new FakeCanvas(0, 0));
    expect(r.viewport).toEqual({ width: 1200, height: 800 });
  });

  it('resizes the backing store when the pixel ratio changes, and keeps watching', () => {
    const canvas = new FakeCanvas(1000, 500);
    const r = renderer(canvas);
    const w = g.window as { devicePixelRatio: number };
    const watch = () => queries.filter((q) => q.media.startsWith('(resolution'));
    expect(watch().map((q) => q.media)).toEqual(['(resolution: 1dppx)']);

    w.devicePixelRatio = 1.5;
    watch()[0]!.listener!();
    expect([canvas.width, canvas.height, r.pixelRatio]).toEqual([1500, 750, 1.5]);
    expect(watch().map((q) => q.media)).toEqual(['(resolution: 1dppx)', '(resolution: 1.5dppx)']);

    // Capped at 2.
    w.devicePixelRatio = 3;
    watch()[1]!.listener!();
    expect([canvas.width, canvas.height, r.pixelRatio]).toEqual([2000, 1000, 2]);
    expect(watch()).toHaveLength(3);
  });
});
