import type { System } from '../System';
import type { World } from '../World';

/**
 * Counts down every living AI unit's timers: hit flash, stagger, exposure, aura boost and skill
 * cooldown. Runs just before SoldierAISystem. A stun is not here: SoldierAISystem checks it first
 * (a stunned unit does nothing that step) and then runs it down.
 */
export class UnitTimersSystem implements System {
  update(world: World, dt: number): void {
    for (const u of world.units) {
      if (!u.alive || u.kind !== 'soldier') continue;
      if (u.flash > 0) u.flash -= dt;
      if (u.stagger > 0) u.stagger -= dt;
      if (u.exposedT > 0) u.exposedT -= dt;
      if (u.buffT > 0) u.buffT -= dt;
      if (u.skillCd > 0) u.skillCd -= dt;
    }
  }
}
