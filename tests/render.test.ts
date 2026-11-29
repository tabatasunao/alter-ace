import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ViewBounds, WorldFrame } from '../src/render/layers';
import { PlayerLayer } from '../src/render/layers/PlayerLayer';
import type { World } from '../src/sim/World';
import { battle, loadTestCatalog } from './helpers';
import { DEFAULT_STATE, MockContext, stubDocument, stylePalette } from './mockCanvas';

const catalog = loadTestCatalog();
const palette = stylePalette();

/** The camera's view as CanvasRenderer computes it, for a 1280×720 canvas. */
function viewOf(world: World, width = 1280, height = 720): ViewBounds {
  const { x, y, zoom: z } = world.camera;
  return { x0: x - width / 2 / z, x1: x + width / 2 / z, y0: y - height / 2 / z, y1: y + height / 2 / z, zoom: z };
}

function frameOf(ctx: MockContext, world: World): WorldFrame {
  return { ctx: ctx.asContext, world, palette, view: viewOf(world) };
}

/** A sortie with the Railgun in hand and the ace at a standstill (steady aim at full strength). */
function railWorld(t: number): World {
  const world = battle(catalog, 1, { slots: ['rail', 'bazooka', 'sniper', 'missile'] });
  const P = world.player!;
  P.active = 0;
  P.vx = 0;
  P.vy = 0;
  world.t = t;
  return world;
}

let unstub: () => void;
beforeAll(() => {
  unstub = stubDocument();
});
afterAll(() => unstub());

describe('PlayerLayer', () => {
  it('draws a new World after an old one (the Railgun overlay starts over)', () => {
    // One PlayerLayer lives for the whole session; its overlays must not carry the old World's clock.
    const layer = new PlayerLayer();
    const ctx = new MockContext();
    const first = railWorld(150);
    expect(() => layer.draw(frameOf(ctx, first))).not.toThrow();
    first.t = 150.5;
    layer.draw(frameOf(ctx, first));

    const second = railWorld(0);
    expect(() => layer.draw(frameOf(ctx, second))).not.toThrow();
    second.t = 1 / 60;
    expect(() => layer.draw(frameOf(ctx, second))).not.toThrow();
    expect(ctx.nonFinite).toBe(0);
    expect(ctx.state()).toEqual(DEFAULT_STATE);
  });
});
