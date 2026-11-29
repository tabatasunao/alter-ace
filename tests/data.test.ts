import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ACTION_IDS } from '../src/data/actions';
import { buildCatalog } from '../src/data/load';
import { actionList, slotIndex } from '../src/game/settings';
import type { GameData } from '../src/data/types';
import { validateGameData } from '../src/data/validate';
import { findMissingPainters } from '../src/render/registryCheck';
import { findMissingSimImplementations } from '../src/sim/registryCheck';
import { loadTestCatalog, readRawData } from './helpers';

describe('game data', () => {
  const catalog = loadTestCatalog();

  it('passes validation', () => {
    expect(validateGameData(catalog.data)).toEqual([]);
  });

  it('only names behaviors, effects, strategies and shapes that exist in code', () => {
    expect(findMissingSimImplementations(catalog)).toEqual([]);
    expect(findMissingPainters(catalog)).toEqual([]);
  });

  it('has frame presets that spend exactly the frame points', () => {
    for (const p of catalog.frameBuild.presets) {
      expect(Object.values(p.build).reduce((a, b) => a + b, 0), p.name).toBe(catalog.frameBuild.points);
    }
  });

  it('has the roster: a frame build with 3 presets, 6 weapons, 6 aim modes, 14 unit classes with 14 unit weapons, 3 damage types', () => {
    expect(catalog.frameBuild.presets).toHaveLength(3);
    expect(catalog.weapons).toHaveLength(6);
    expect(catalog.aimModes).toHaveLength(6);
    expect(catalog.classes).toHaveLength(14);
    expect(catalog.unitWeapons).toHaveLength(14);
    expect(catalog.damageTypes.map((t) => t.id)).toEqual(['kinetic', 'beam', 'blast']);
  });

  it('makes about half of each army normal ALTERs', () => {
    for (const mix of [catalog.armies.allyMix, catalog.armies.enemyMix]) {
      const named = Object.values(mix).reduce((a, b) => a + b, 0);
      const normal = (1 - named) + (mix.beamTrooper ?? 0); // the filler (Trooper) plus Beam Troopers
      expect(catalog.unitClass(catalog.armies.fillerClass).aceHitMul).toBeGreaterThan(1);
      expect(normal).toBeGreaterThan(0.45);
      expect(normal).toBeLessThan(0.55);
    }
  });

  it('arms both armies with every damage type, including beams', () => {
    const typesOf = (mix: Record<string, number>) =>
      new Set(
        [...Object.keys(mix), catalog.armies.fillerClass].map((id) => catalog.unitWeapon(catalog.unitClass(id).weapon).damageType),
      );
    expect(typesOf(catalog.armies.allyMix)).toEqual(new Set(['kinetic', 'beam', 'blast']));
    expect(typesOf(catalog.armies.enemyMix)).toEqual(new Set(['kinetic', 'beam', 'blast']));
  });

  it('rejects broken data with every problem listed', () => {
    const broken = structuredClone(readRawData()) as unknown as GameData;
    broken.armies.enemyMix.striker = 0.9;
    broken.loadout.defaultLoadout.slots = ['rail', 'rail', 'sniper', 'repair'];
    broken.aimModes.modes[1]!.key = '5';
    const errors = validateGameData(broken);
    expect(errors.some((e) => e.includes('enemyMix'))).toBe(true);
    expect(errors.some((e) => e.includes('unknown weapon "repair"'))).toBe(true);
    expect(errors.some((e) => e.includes('equipped twice'))).toBe(true);
    expect(errors.some((e) => e.includes('key "5"'))).toBe(true);
    expect(() => buildCatalog(broken as never)).toThrow(/Invalid game data/);
  });

  it('rejects unknown damage types and armor, and armor missing a damage type', () => {
    const broken = structuredClone(readRawData()) as unknown as GameData;
    broken.weapons.weapons[0]!.damageType = 'sonic';
    broken.units.classes[0]!.armor = 'mithril';
    delete broken.damage.armor[1]!.vs.blast;
    const errors = validateGameData(broken);
    expect(errors).toContain('weapons.bazooka.damageType: unknown damage type "sonic"');
    expect(errors).toContain('units.trooper.armor: unknown armor "mithril"');
    expect(errors).toContain('damage.armor.plate.vs.blast must be a number >= 0');
  });

  it('rejects broken unit weapons', () => {
    const broken = structuredClone(readRawData()) as unknown as GameData;
    broken.units.classes[0]!.weapon = 'flamer';
    broken.units.classes.find((c) => c.id === 'striker')!.kiteDistance = -5;
    broken.units.classes.find((c) => c.id === 'beamTrooper')!.aceHitMul = 0;
    const lance = broken.unitWeapons.weapons.find((w) => w.id === 'beamLance')!;
    (lance as { lock: number }).lock = 5;
    broken.unitWeapons.weapons[0]!.damageType = 'sonic';
    const errors = validateGameData(broken);
    expect(errors).toContain('units.trooper.weapon: unknown unit weapon "flamer"');
    expect(errors).toContain('units.striker.kiteDistance must be > 0');
    expect(errors).toContain('units.beamTrooper.aceHitMul must be > 0');
    expect(errors).toContain('unitWeapons.beamLance: need charge > 0 and 0 <= lock < charge');
    expect(errors).toContain('unitWeapons.assaultRifle.damageType: unknown damage type "sonic"');
  });

  it('rejects values that would stall or break the battle, and lists missing objects instead of throwing', () => {
    const fixture = () => {
      const raw = structuredClone(readRawData()) as unknown as GameData;
      const path = fileURLToPath(new URL('./fixtures/extraWeapons.json', import.meta.url));
      raw.weapons.weapons.push(...(JSON.parse(readFileSync(path, 'utf8')) as GameData['weapons']).weapons);
      return raw;
    };
    const weapon = (raw: GameData, id: string) => raw.weapons.weapons.find((w) => w.id === id) as unknown as Record<string, unknown>;
    const cases: [string, (raw: GameData) => void, string][] = [
      ['finite mag, no reload', (r) => (weapon(r, 'bazooka').reload = 0), 'weapons.bazooka.reload must be > 0 with a magazine'],
      ['saber lunge of 0 s', (r) => (weapon(r, 'saber').lungeDuration = 0), 'weapons.saber: need lungeDuration and slash > 0, stopDistance and iframes >= 0'],
      ['negative saber stop distance', (r) => (weapon(r, 'saber').stopDistance = -1), 'weapons.saber: need lungeDuration and slash > 0, stopDistance and iframes >= 0'],
      ['fire rate multiplier of 0 at no points', (r) => (r.frames.stats.fireRate.min = 0), 'frames.stats.fireRate: needs min and max, both > 0'],
      ['missing frame stat', (r) => delete (r.frames.stats as Partial<GameData['frames']['stats']>).dash, 'frames.stats.dash: needs min and max, both > 0'],
      ['bullet speed 0', (r) => (weapon(r, 'rifle').speed = 0), 'weapons.rifle: speed and dmg must be > 0'],
      ['beam dmg 0', (r) => (weapon(r, 'beamRifle').dmg = 0), 'weapons.beamRifle: speed and dmg must be > 0'],
      ['shotgun range 0', (r) => (weapon(r, 'shotgun').range = 0), 'weapons.shotgun: need range > 0 and dmg >= 0'],
      ['missile salvo 1.5', (r) => (weapon(r, 'missile').salvo = 1.5), 'weapons.missile.salvo must be a whole number > 0'],
      ['missile launch speed 0', (r) => (weapon(r, 'missile').launchSpeed = 0), 'weapons.missile: need launchSpeed and life > 0, splash and splashDmg >= 0'],
      ['mortar flight 0', (r) => (weapon(r, 'mortar').flight = 0), 'weapons.mortar: need flight and splash > 0, splashDmg >= 0 and a number leadFactor'],
      ['mortar splash 0', (r) => (weapon(r, 'mortar').splash = 0), 'weapons.mortar: need flight and splash > 0, splashDmg >= 0 and a number leadFactor'],
      ['mortar leadFactor missing', (r) => delete weapon(r, 'mortar').leadFactor, 'weapons.mortar: need flight and splash > 0, splashDmg >= 0 and a number leadFactor'],
      ['mortar stun missing', (r) => delete weapon(r, 'mortar').stun, 'weapons.mortar.stun: need radius > 0, time > 0 and exposedMul >= 1'],
      ['shotgun knock missing', (r) => delete weapon(r, 'shotgun').knock, 'weapons.shotgun: need pellets >= 1, knock.push >= 0, knock.time > 0, jolt.distance and jolt.carry >= 0 and jolt.time > 0'],
      ['enemy count step 0', (r) => (r.loadout.enemyCount.step = 0), 'loadout.enemyCount: need min <= max and step > 0'],
      ['default enemies outside the range', (r) => (r.loadout.defaultLoadout.enemies = 10), 'loadout.defaultLoadout.enemies must be within loadout.enemyCount'],
      ['reticle interval 0', (r) => (r.aimModes.reticleInterval = 0), 'aimModes.reticleInterval must be > 0'],
      ['unit size 0', (r) => (r.units.classes[0]!.size = 0), 'units.trooper: hp, speed and size must be > 0'],
      ['aura fire rate 0', (r) => (r.units.classes.find((c) => c.aura)!.aura!.fireRateMul = 0), '.aura: radius and fireRateMul must be > 0'],
      ['retarget range reversed', (r) => (r.battle.ai.retargetMin = r.battle.ai.retargetMax + 1), 'battle.ai: need 0 <= retargetMin <= retargetMax'],
      ['tutorial stage keys missing', (r) => delete (r.armies.tutorial.stages[0] as unknown as Record<string, unknown>).keys, '.keys: each must be an action id or "slots"'],
      ['tutorial stage spawn missing', (r) => delete (r.armies.tutorial.stages[0] as unknown as Record<string, unknown>).spawn, '.spawn must be a list (empty for none)'],
    ];
    expect(validateGameData(fixture())).toEqual([]);
    for (const [name, mutate, message] of cases) {
      const raw = fixture();
      mutate(raw);
      let errors: string[] = [];
      expect(() => (errors = validateGameData(raw)), name).not.toThrow();
      expect(errors.some((e) => e.includes(message)), `${name}: ${errors.join(' | ')}`).toBe(true);
    }
  });

  it('lets tutorial stages name every rebindable action and nothing else', () => {
    const raw = structuredClone(readRawData()) as unknown as GameData;
    const stage = raw.armies.tutorial.stages.find((s) => s.keys.length > 0)!;
    stage.keys = [...ACTION_IDS, 'slots'];
    expect(validateGameData(raw)).toEqual([]);
    expect(actionList(2).filter((a) => slotIndex(a) < 0)).toEqual([...ACTION_IDS]);
    stage.keys = ['jump'];
    expect(validateGameData(raw)).toContain(`armies.tutorial.${stage.id}.keys: each must be an action id or "slots"`);
  });

  it('reports a unit weapon whose behavior has no implementation', () => {
    const raw = structuredClone(readRawData()) as unknown as GameData;
    (raw.unitWeapons.weapons[0] as { behavior: string }).behavior = 'flamer';
    expect(findMissingSimImplementations(buildCatalog(raw as never))).toEqual(['unit weapon "assaultRifle": no behavior "flamer"']);
  });

  it('reports a weapon whose behavior has no implementation', () => {
    const raw = structuredClone(readRawData()) as unknown as GameData;
    (raw.weapons.weapons[0] as { behavior: string }).behavior = 'plasmaWhip';
    expect(findMissingSimImplementations(buildCatalog(raw as never))).toEqual([
      'weapon "bazooka": no behavior "plasmaWhip"',
    ]);
  });
});
