import type { Soldier, Unit } from '../entities';
import type { World } from '../World';

/** A unit holding a turn to charge an attack at the ace, and when that attack is due to fire. */
export interface AceChargeTurn {
  readonly unit: Soldier;
  readonly fireAt: number;
}

/** Who is charging an attack at the ace, and when the last attack that went off fired. */
export interface AceChargeLedger {
  holders: AceChargeTurn[];
  /** Battle time of the latest charged attack at the ace that fired. */
  lastFiredAt: number;
}

/**
 * Asks for a turn to charge an attack of `chargeTime` at the ace (battle.json → ai.aceCharges).
 * At most `max` units hold a turn at once; a holder that died, was stunned or knocked back, lost
 * its target or finished gives it back. Returns the extra charge time that keeps this attack `gap`
 * after the latest one still charging or already fired, or null when every turn is taken. A turn
 * given back before its attack fired does not hold up later ones.
 */
export function claimAceCharge(world: World, unit: Soldier, chargeTime: number): number | null {
  const cfg = world.catalog.battle.ai.aceCharges;
  const ledger = world.aceCharges;
  const live: AceChargeTurn[] = [];
  let latest = ledger.lastFiredAt;
  for (const h of ledger.holders) {
    if (h.unit.alive && h.unit.action?.sightLine?.target.kind === 'player') {
      live.push(h);
      latest = Math.max(latest, h.fireAt);
    } else if (h.fireAt <= world.t) {
      // Its attack went off before the turn came back.
      ledger.lastFiredAt = Math.max(ledger.lastFiredAt, h.fireAt);
      latest = Math.max(latest, h.fireAt);
    }
  }
  ledger.holders = live;
  if (live.length >= cfg.max) return null;
  const due = world.t + chargeTime;
  const fireAt = Math.max(due, latest + cfg.gap);
  live.push({ unit, fireAt });
  return fireAt - due;
}

/**
 * Extra charge time for a charged attack of `chargeTime` at `target`: 0 at anyone but the ace;
 * at the ace, the turn's delay, or null to hold fire (no turn free).
 */
export function aceChargeDelay(world: World, unit: Soldier, target: Unit, chargeTime: number): number | null {
  return target.kind === 'player' ? claimAceCharge(world, unit, chargeTime) : 0;
}
