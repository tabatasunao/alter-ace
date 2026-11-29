import { describe, expect, it, vi } from 'vitest';

describe('module import order', () => {
  it('loads a weapon behavior first without hitting an import cycle', async () => {
    vi.resetModules();
    await expect(import('../src/sim/weapons/behaviors/rail')).resolves.toBeDefined();
    const { WEAPON_BEHAVIORS } = await import('../src/sim/weapons/registry');
    expect(WEAPON_BEHAVIORS.rail).toBeDefined();
  });

  it('loads a unit weapon behavior that asks about the ace weapons first', async () => {
    vi.resetModules();
    await expect(import('../src/sim/ai/weapons/behaviors/saber')).resolves.toBeDefined();
    const { WEAPON_BEHAVIORS } = await import('../src/sim/weapons/registry');
    expect(WEAPON_BEHAVIORS.saber.parries).toBe(true);
  });
});
