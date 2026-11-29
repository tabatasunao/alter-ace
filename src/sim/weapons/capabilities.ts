import type { Player } from '../entities';
import { behaviorFor } from './registry';

/**
 * Questions about the ace's weapons that depend on what a behavior can do (WeaponBehavior flags),
 * not on its name. Kept apart from the behaviors, which must not import the registry.
 */

/** Whether the ace has a blade out: the active hardpoint's behavior parries (the Beam Saber). */
export function holdsBlade(P: Player): boolean {
  const slot = P.slots[P.active];
  return !!slot && behaviorFor(slot.def).parries === true;
}
