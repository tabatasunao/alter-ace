import { clamp } from '../../../core/math';
import type { MortarWeapon } from '../../../data/types';
import { aceHit, type Player, type Soldier } from '../../entities';
import type { World } from '../../World';
import { burstAngle, type WeaponBehavior } from '../WeaponBehavior';

/** Burst shells land at random this share of the mortar's range from the ace (nearest, farthest). */
const BURST_NEAR = 0.3;
const BURST_FAR = 0.8;

/**
 * A lobbed shell aimed where the target is heading, steering in flight to land on it (Mortar). Its
 * center stuns and exposes (StunSpec).
 */
export const mortar: WeaponBehavior<MortarWeapon> = {
  fire({ world, player: P, weapon: w, targets }) {
    const t = targets[0]!;
    const lead = w.flight * w.leadFactor;
    lobShell(world, P, w, t.x + t.vx * lead, t.y + t.vy * lead, t);
    return 1;
  },
  burst(ctx) {
    const { world, player: P, weapon: w } = ctx;
    for (let i = 0; i < ctx.count; i++) {
      const a = burstAngle(ctx);
      const r = w.range * world.random.range(BURST_NEAR, BURST_FAR);
      lobShell(world, P, w, P.x + Math.cos(a) * r, P.y + Math.sin(a) * r, null);
    }
  },
};

/** Lobs a shell from the ace to (tx, ty), kept on the field. With a target it steers after it in flight. */
function lobShell(world: World, P: Player, w: MortarWeapon, tx: number, ty: number, target: Soldier | null): void {
  world.addShot({
    kind: 'mortar',
    x: P.x,
    y: P.y,
    sx: P.x,
    sy: P.y,
    tx: clamp(tx, 0, world.width),
    ty: clamp(ty, 0, world.height),
    t: 0,
    flight: w.flight,
    splash: w.splash,
    splashDmg: w.splashDmg,
    stun: w.stun,
    target,
    track: target ? w.track : 0,
    lead: target ? w.leadFactor : 0,
    team: P.team,
    ...aceHit(w),
  });
}
