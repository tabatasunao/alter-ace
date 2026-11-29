import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ScreenFrame, ViewBounds, WorldFrame } from '../src/render/layers';
import { EffectLayer } from '../src/render/layers/EffectLayer';
import { GridLayer } from '../src/render/layers/GridLayer';
import { GroundLayer } from '../src/render/layers/GroundLayer';
import { ImpactFlashLayer } from '../src/render/layers/ImpactFlashLayer';
import { JoystickLayer } from '../src/render/layers/JoystickLayer';
import { PlayerLayer } from '../src/render/layers/PlayerLayer';
import { ShotLayer } from '../src/render/layers/ShotLayer';
import { SightLineLayer } from '../src/render/layers/SightLineLayer';
import { ThreatLayer } from '../src/render/layers/ThreatLayer';
import { UnitLayer } from '../src/render/layers/UnitLayer';
import { EFFECT_PAINTERS } from '../src/render/painters/effectPainters';
import { ENEMY } from '../src/sim/entities';
import { msg } from '../src/sim/messages';
import type { World } from '../src/sim/World';
import { battlePipeline } from '../src/sim/pipelines';
import { addSoldier, arena, battle, loadTestCatalog, run } from './helpers';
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

describe('every layer on a busy battle frame', () => {
  it('draws without throwing, with finite numbers, leaves the drawing state at its defaults, and changes nothing in the World', () => {
    const world = battle(catalog, 2);
    run(world, battlePipeline({ read: () => ({ x: 0.4, y: -0.2 }) }), 12);
    const P = world.player!;
    // Exercise the hurt, release and lunge-free states as well.
    P.hurtT = 0.1;
    P.hurtK = 1;
    world.impact.hurt = 0.5;
    world.impact.flash = 0.4;
    world.impact.flashPeak = 0.8;
    const before = JSON.stringify({ t: world.t, fx: world.fx.length, shots: world.shots.length, units: world.units.map((u) => [u.x, u.y, u.hp]) });
    const ctx = new MockContext();
    const worldLayers = [new GridLayer(), new GroundLayer(), new UnitLayer(), new SightLineLayer(), new ShotLayer(), new EffectLayer(), new PlayerLayer()];
    const screenLayers = [new ImpactFlashLayer(), new ThreatLayer(), new JoystickLayer({ active: true, ox: 100, oy: 600, x: 0.5, y: -0.5 })];
    for (let i = 0; i < 2; i++) {
      for (const layer of worldLayers) layer.draw(frameOf(ctx, world));
      for (const layer of screenLayers) layer.draw({ ctx: ctx.asContext, world, palette, view: viewOf(world), width: 1280, height: 720, flash: 1, previewFlash: 0 });
    }
    expect(ctx.drawCalls).toBeGreaterThan(100);
    expect(ctx.nonFinite).toBe(0);
    expect(ctx.state()).toEqual(DEFAULT_STATE);
    expect(JSON.stringify({ t: world.t, fx: world.fx.length, shots: world.shots.length, units: world.units.map((u) => [u.x, u.y, u.hp]) })).toBe(before);
  });
});

describe('off-screen culling', () => {
  it('skips effects, aura rings and sight lines outside the view, and keeps those that reach into it', () => {
    const world = arena(catalog);
    const v = viewOf(world);
    const far = v.x1 + 2000;
    world.fx = [
      { type: 'boom', x: far, y: v.y0, t: 0.1, life: 0.5, r: 40, tone: 'enemy' },
      { type: 'smoke', x: far, y: v.y1, t: 0.1, life: 1, r: 50 },
      { type: 'line', x: far, y: v.y0, x2: far + 100, y2: v.y1, t: 0.1, life: 0.3, tone: 'ally', width: 4 },
    ];
    const ctx = new MockContext();
    new EffectLayer().draw(frameOf(ctx, world));
    expect(ctx.drawCalls).toBe(0);

    // A beam fired from off-screen across the view, and a blast just outside whose ring reaches in.
    world.fx = [
      { type: 'heavyBeam', x: v.x0 - 500, y: (v.y0 + v.y1) / 2, x2: v.x1 + 500, y2: (v.y0 + v.y1) / 2, t: 0.1, life: 0.6, tone: 'enemy', width: 28 },
      { type: 'boom', x: v.x1 + 30, y: (v.y0 + v.y1) / 2, t: 0.1, life: 0.5, r: 40, tone: 'enemy' },
    ];
    new EffectLayer().draw(frameOf(ctx, world));
    expect(ctx.calls.get('stroke') ?? 0).toBeGreaterThanOrEqual(8);
    expect(ctx.calls.get('arc') ?? 0).toBeGreaterThanOrEqual(1);

    const commander = addSoldier(world, 'commander', ENEMY, far, v.y0);
    expect(commander.def.aura).toBeTruthy();
    ctx.resetCounts();
    new GroundLayer().draw(frameOf(ctx, world));
    expect(ctx.drawCalls).toBe(0);
    commander.x = v.x1 + commander.def.aura!.radius - 10;
    new GroundLayer().draw(frameOf(ctx, world));
    expect(ctx.drawCalls).toBe(1);
    expect(ctx.state()).toEqual(DEFAULT_STATE);
  });
});
