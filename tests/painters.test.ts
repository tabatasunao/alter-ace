import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { RailWeapon, SniperWeapon } from '../src/data/types';
import { shakeOffset } from '../src/render/impactView';
import { recolorTone, withAlpha } from '../src/render/palette';
import { CANVAS_TEXT_KEYS, EFFECT_PAINTERS, type EffectPainter } from '../src/render/painters/effectPainters';
import { SHOT_LOOKS, type ShotPass } from '../src/render/painters/shotPainters';
import { UNIT_PAINTERS } from '../src/render/painters/unitPainters';
import { createWeaponOverlays, type WeaponOverlay } from '../src/render/painters/weaponOverlays';
import { ALLY, ENEMY, type Effect, type EffectType, type HitResult, type Projectile, type ProjectileKind } from '../src/sim/entities';
import { newImpactState } from '../src/sim/impact';
import { msg } from '../src/sim/messages';
import { battlePipeline } from '../src/sim/pipelines';
import { addSoldier, arena, battle, loadFixtureCatalog, loadTestCatalog, run } from './helpers';
import { DEFAULT_STATE, MockContext, stylePalette } from './mockCanvas';

const catalog = loadTestCatalog();
const palette = stylePalette();
const AGES = [0, 0.5, 0.99];

type Samples = { readonly [T in EffectType]: readonly Extract<Effect, { type: T }>[] };

/** At least one effect of every type, with the variants that change how it is drawn. */
const EFFECTS: Samples = {
  boom: [{ type: 'boom', x: 10, y: 10, t: 0, life: 0.5, r: 40, tone: 'enemy' }],
  debris: [{ type: 'debris', x: 10, y: 10, t: 0, life: 0.6, vx: 30, vy: -20, s: 3, tone: 'ally' }],
  spark: [{ type: 'spark', x: 10, y: 10, t: 0, life: 0.2, tone: 'accent' }],
  line: [{ type: 'line', x: 0, y: 0, t: 0, life: 0.3, x2: 300, y2: 40, tone: 'semiAce', width: 6 }],
  slug: [
    { type: 'slug', x: 0, y: 0, t: 0, life: 0.45, x2: 600, y2: 0, tone: 'ace', width: 8, full: false },
    { type: 'slug', x: 0, y: 0, t: 0, life: 0.45, x2: 0, y2: 0, tone: 'ace', width: 12, full: true },
  ],
  heavyBeam: [
    { type: 'heavyBeam', x: 0, y: 0, t: 0, life: 0.6, x2: 0, y2: 900, tone: 'enemy', width: 28 },
    // No muzzle flare at zero width: the painter stops early.
    { type: 'heavyBeam', x: 0, y: 0, t: 0, life: 0.6, x2: 0, y2: 900, tone: 'enemy', width: 0 },
  ],
  slash: [{ type: 'slash', x: 0, y: 0, t: 0, life: 0.25, a: 1, half: 1.2, r: 70, tone: 'ace' }],
  emp: [{ type: 'emp', x: 0, y: 0, t: 0, life: 0.5, r: 120 }],
  pulse: [{ type: 'pulse', x: 0, y: 0, t: 0, life: 0.5, r: 90, tone: 'ally' }],
  ghost: [{ type: 'ghost', x: 0, y: 0, t: 0, life: 0.3 }],
  flare: [{ type: 'flare', x: 0, y: 0, t: 0, life: 0.15, r: 30, tone: 'danger' }],
  smoke: [{ type: 'smoke', x: 0, y: 0, t: 0, life: 1.2, r: 50 }],
  callout: [{ type: 'callout', x: 0, y: -30, t: 0, life: 1.1, msg: msg('callout.kills', { n: 12 }), tone: 'release', size: 22 }],
  hitMarker: [
    { type: 'hitMarker', x: 0, y: 0, t: 0, life: 0.75, result: 'critical', dtype: 'kinetic', label: true },
    { type: 'hitMarker', x: 0, y: 0, t: 0, life: 0.3, result: 'resisted', dtype: null, label: false },
    { type: 'hitMarker', x: 0, y: 0, t: 0, life: 0.75, result: 'shielded', dtype: 'beam', label: true },
    { type: 'hitMarker', x: 0, y: 0, t: 0, life: 0.75, result: 'exposed', dtype: 'blast', label: true },
  ],
};

/** Paints with `paint` and checks it threw nothing, passed only finite numbers, and left the state at its defaults. */
function expectClean(paint: (ctx: MockContext) => void): MockContext {
  const ctx = new MockContext();
  paint(ctx);
  expect(ctx.nonFinite).toBe(0);
  expect(ctx.state()).toEqual(DEFAULT_STATE);
  return ctx;
}

describe('effect painters', () => {
  it.each(Object.keys(EFFECT_PAINTERS) as EffectType[])('%s draws at every age and restores the drawing state', (type) => {
    // EffectLayer resets globalAlpha after all effects; everything else is the painter's to put back.
    for (const sample of EFFECTS[type] as readonly Effect[]) {
      for (const k of AGES) {
        const f = { ...sample, t: k * sample.life } as Effect;
        const ctx = expectClean((c) => {
          (EFFECT_PAINTERS[type] as EffectPainter<Effect>).paint(c.asContext, f, k, palette);
          c.globalAlpha = 1;
        });
        expect(ctx.drawCalls).toBeGreaterThan(0);
      }
    }
  });
});

describe('unit painters', () => {
  it.each(Object.keys(UNIT_PAINTERS))('%s draws for both armies, moving or not, with or without a target', (shape) => {
    const world = arena(catalog);
    const ally = addSoldier(world, 'trooper', ALLY, 500, 500);
    const enemy = addSoldier(world, 'marksman', ENEMY, 700, 500);
    enemy.vx = 40;
    ally.target = enemy;
    for (const u of [ally, enemy]) {
      const ctx = expectClean((c) => UNIT_PAINTERS[shape]!.paint(c.asContext, u, palette.tone('ally'), palette));
      expect(ctx.drawCalls).toBeGreaterThan(0);
    }
  });
});

describe('shot looks', () => {
  it('draws every projectile kind', () => {
    // A battle where the ace carries one weapon of each projectile family, so every kind flies.
    const fixture = loadFixtureCatalog();
    const world = battle(fixture, 3, { slots: ['rifle', 'beamRifle', 'mortar', 'missile'] });
    const seen = new Map<ProjectileKind, Projectile>();
    const sim = battlePipeline({ read: () => ({ x: 0, y: 0 }) });
    for (let i = 0; i < 40 && seen.size < Object.keys(SHOT_LOOKS).length; i++) {
      world.player!.active = i % 4;
      run(world, sim, 0.5);
      for (const p of world.shots) if (!seen.has(p.kind)) seen.set(p.kind, p);
    }
    expect([...seen.keys()].sort()).toEqual(Object.keys(SHOT_LOOKS).sort());
    for (const [kind, p] of seen) {
      for (const pass of SHOT_LOOKS[kind] as readonly ShotPass<Projectile>[]) {
        const ctx = expectClean((c) => {
          c.beginPath();
          pass.trace(c.asContext, p);
        });
        expect(typeof pass.color(p, palette)).toBe('string');
        expect(pass.width ? Number.isFinite(pass.width(p)) : true).toBe(true);
        expect((ctx.calls.get('moveTo') ?? 0) + (ctx.calls.get('rect') ?? 0)).toBeGreaterThan(0);
        // A pass only adds to the path: ShotLayer strokes or fills it.
        expect(ctx.drawCalls).toBe(0);
      }
    }
  });
});

describe('weapon overlays', () => {
  /** A sortie with weapon `id` in the active slot. */
  function armed(id: string) {
    const world = battle(catalog, 1, { slots: [id, ...catalog.loadout.defaultLoadout.slots.filter((s) => s !== id)].slice(0, 4) });
    const P = world.player!;
    P.active = 0;
    const target = addSoldier(world, 'trooper', ENEMY, P.x + 200, P.y);
    P.reticle = target;
    return { world, P, slot: P.slots[0]!, target };
  }

  it('the Railgun overlay draws moving, at rest and through the snap-in', () => {
    const { world, P, slot, target } = armed('rail');
    const overlay = createWeaponOverlays().rail as WeaponOverlay;
    const top = P.frame.speed;
    for (const [speed, t] of [
      [top, 1],
      [0, 1.02],
      [0, 1.1],
      [0, 1.5],
      [top * 0.5, 1.52],
    ] as const) {
      P.vx = speed;
      overlay.update!(slot, P, t);
      const b = overlay.brackets!(slot, P);
      expect(b.out).toBeGreaterThanOrEqual(0);
      expect(b.width).toBeGreaterThan(0);
      expectClean((c) => overlay.ace!(c.asContext, slot, P, palette, world.camera.zoom));
    }
    expect((slot.def as RailWeapon).steady).toBeTruthy();
    void target;
  });

  it('the Sniper Rifle overlay draws through its sight time', () => {
    const { P, slot, target } = armed('sniper');
    const overlay = createWeaponOverlays().sniper as WeaponOverlay;
    const sight = (slot.def as SniperWeapon).sight;
    slot.ammo = Math.max(1, slot.ammo);
    slot.reloadT = 0;
    for (const k of AGES) {
      // Nothing until the sight time starts (k = 0), then a line and a closing ring.
      slot.cd = sight * (1 - k);
      const ctx = expectClean((c) => overlay.target!(c.asContext, slot, P, target, palette));
      expect(ctx.drawCalls > 0).toBe(k > 0);
    }
  });
});

describe('canvas text keys', () => {
  it('cover every callout the sim emits and every hit label', () => {
    const sim = fileURLToPath(new URL('../src/sim', import.meta.url));
    const emitted = new Set<string>();
    for (const file of readdirSync(sim, { recursive: true }) as string[]) {
      if (!file.endsWith('.ts')) continue;
      for (const m of readFileSync(join(sim, file), 'utf8').matchAll(/['"](callout\.\w+)['"]/g)) emitted.add(m[1]!);
    }
    expect(emitted.size).toBeGreaterThan(0);
    for (const key of emitted) expect(CANVAS_TEXT_KEYS).toContain(key);
    const results: readonly HitResult[] = ['critical', 'resisted', 'shielded', 'exposed'];
    for (const r of results) expect(CANVAS_TEXT_KEYS).toContain(`hit.${r}`);
  });
});

describe('render helpers', () => {
  it('withAlpha turns #rgb and #rrggbb into rgba()', () => {
    expect(withAlpha('#ff8000', 0.5)).toBe('rgba(255,128,0,0.5)');
    expect(withAlpha('#f80', 0.25)).toBe('rgba(255,136,0,0.25)');
    expect(withAlpha('0b1118', 1)).toBe('rgba(11,17,24,1)');
  });

  it('recolorTone swaps one tone in all three shades and leaves the rest', () => {
    const p = recolorTone(palette, 'ace', 'release');
    expect(p.tone('ace')).toBe(palette.tone('release'));
    expect(p.dim('ace')).toBe(palette.dim('release'));
    expect(p.aura('ace')).toBe(palette.aura('release'));
    expect(p.tone('enemy')).toBe(palette.tone('enemy'));
    expect(p.field).toBe(palette.field);
  });

  it('shakeOffset: none at rest, vertical only when small, both ways when big, more when zoomed out', () => {
    const impact = newImpactState();
    expect(shakeOffset(impact, 1, 1)).toEqual({ x: 0, y: 0 });
    impact.clock = 0.37;
    impact.shake = 2;
    const small = shakeOffset(impact, 1, 1);
    expect(small.x).toBe(0);
    expect(Math.abs(small.y)).toBeGreaterThan(0);
    expect(Math.abs(small.y)).toBeLessThanOrEqual(2);
    impact.shake = 10;
    const big = shakeOffset(impact, 1, 1);
    expect(Math.abs(big.x)).toBeGreaterThan(0);
    const far = shakeOffset(impact, 0.5, 1);
    expect(Math.abs(far.y)).toBeCloseTo(Math.abs(big.y) * 1.25);
    expect(shakeOffset(impact, 1, 0)).toEqual({ x: 0, y: 0 });
  });
});
