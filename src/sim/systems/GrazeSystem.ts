import type { FlyingShot } from '../entities';
import { noteGraze } from '../graze';
import { activePlayer, type System } from '../System';
import type { World } from '../World';

/**
 * Near misses by enemy shots. A flying shot that comes within the graze radius of the ace's hull
 * and then leaves it without touching the ace counts once (src/sim/graze.ts). A shot that touches
 * the ace (a hit, or a close dodge during a dash) never counts: the projectile motion's swept test
 * marks it (`touchedAce`), so a fast shot that crosses the hull between steps counts as touched.
 * Runs after ProjectileSystem.
 * Built per battle, so its tracking starts fresh.
 */
export class GrazeSystem implements System {
  /** Shots inside the graze zone, with the closest they came to the hull and the step they were last seen. */
  private readonly near = new Map<FlyingShot, NearMiss>();
  /** Shots that touched the ace. */
  private readonly touched = new WeakSet<FlyingShot>();
  private step = 0;

  update(world: World): void {
    const P = activePlayer(world);
    if (!P) return;
    const radius = world.catalog.battle.player.superRelease.charge.graze.radius;
    const step = ++this.step;
    for (const p of world.shots) {
      if (p.kind === 'mortar' || p.team === P.team || this.touched.has(p)) continue;
      const edge = Math.hypot(p.x - P.x, p.y - P.y) - P.size * 0.5 - p.r;
      if (edge <= 0 || p.touchedAce) {
        this.touched.add(p);
        this.near.delete(p);
      } else if (edge <= radius) {
        const n = this.near.get(p);
        if (n) {
          n.edge = Math.min(edge, n.edge);
          n.seen = step;
        } else {
          this.near.set(p, { edge, seen: step });
        }
      } else {
        const n = this.near.get(p);
        if (n) {
          noteGraze(world, P, n.edge, 'shot');
          this.near.delete(p);
        }
      }
    }
    // A tracked shot not seen this step is gone. One that ran out of life inside the zone without
    // touching the ace passed by.
    for (const [p, n] of this.near) {
      if (n.seen === step) continue;
      this.near.delete(p);
      if (p.life <= 0 && !p.touchedAce) noteGraze(world, P, n.edge, 'shot');
    }
  }
}

interface NearMiss {
  /** Closest the shot came to the hull. */
  edge: number;
  /** The GrazeSystem step it was last seen in. */
  seen: number;
}
