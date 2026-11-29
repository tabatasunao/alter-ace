import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ScreenFrame, ViewBounds, WorldFrame } from '../src/render/layers';
import { GridLayer } from '../src/render/layers/GridLayer';
import { PlayerLayer } from '../src/render/layers/PlayerLayer';
import { ThreatLayer } from '../src/render/layers/ThreatLayer';
import { EFFECT_PAINTERS } from '../src/render/painters/effectPainters';
import { ENEMY } from '../src/sim/entities';
import { msg } from '../src/sim/messages';
import type { World } from '../src/sim/World';
import { addSoldier, arena, battle, loadTestCatalog } from './helpers';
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

describe('canvas text', () => {
  it('leaves the text baseline at its default after the sector labels', () => {
    const ctx = new MockContext();
    const world = battle(catalog, 1);
    new GridLayer().draw(frameOf(ctx, world));
    expect(ctx.texts.length).toBeGreaterThan(0);
    expect(ctx.texts.every((x) => x.textBaseline === 'top')).toBe(true);
    expect(ctx.state()).toEqual(DEFAULT_STATE);
  });

  it('draws callouts and hit labels on the alphabetic baseline, whatever came before', () => {
    const ctx = new MockContext();
    ctx.textBaseline = 'top';
    EFFECT_PAINTERS.callout.paint(ctx.asContext, { type: 'callout', x: 0, y: -30, t: 0.5, life: 1, msg: msg('callout.kills', { n: 3 }), tone: 'release', size: 22 }, 0.5, palette);
    ctx.textBaseline = 'top';
    EFFECT_PAINTERS.hitMarker.paint(ctx.asContext, { type: 'hitMarker', x: 0, y: 0, t: 0.1, life: 0.75, result: 'critical', dtype: 'kinetic', label: true }, 0.2, palette);
    expect(ctx.texts.map((x) => x.textBaseline)).toEqual(['alphabetic', 'alphabetic']);
    // The kills callout sits wholly above its point, 30 above the ace: clear of the ace's body.
    expect(ctx.texts[0]!.y).toBeLessThanOrEqual(-30);
  });
});

describe('ThreatLayer', () => {
  function screenFrame(ctx: MockContext, world: World, width: number, height: number): ScreenFrame {
    return { ctx: ctx.asContext, world, palette, view: viewOf(world, width, height), width, height, flash: 1, previewFlash: 0 };
  }

  it.each([
    ['above', -1],
    ['below', 1],
  ])('puts the badge of a threat %s the view on that side, even in a short window', (_side, dir) => {
    for (const height of [720, 240, 120]) {
      const world = arena(catalog);
      const P = world.player!;
      world.camera.x = P.x;
      world.camera.y = P.y;
      const semi = addSoldier(world, 'marksman', ENEMY, P.x, P.y + dir * 2000);
      semi.stalking = true;
      const ctx = new MockContext();
      new ThreatLayer().draw(screenFrame(ctx, world, 1280, height));
      expect(ctx.texts).toHaveLength(1);
      expect(Math.sign(ctx.texts[0]!.y - height / 2)).toBe(dir);
      expect(ctx.state()).toEqual(DEFAULT_STATE);
    }
  });
});
