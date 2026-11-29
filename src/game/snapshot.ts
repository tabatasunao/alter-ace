import type { BattleStats, World } from '../sim/World';
import { rateSortie, type SortieRating } from './rating';

/**
 * A finished sortie as it stood when it ended. The World keeps running behind the result card
 * (allies and enemies fight on after a defeat), so the card and the career both read this.
 */
export interface SortieSnapshot {
  readonly win: boolean;
  /** Battle clock at the end, in seconds. */
  readonly endAt: number;
  readonly stats: Readonly<BattleStats>;
  readonly enemiesLeft: number;
  /** The rating (null when the ace was lost). */
  readonly rating: SortieRating | null;
  /** The ace's Full Arms gauge, 0–1. */
  readonly releaseCharge: number;
}

/** Copies what the result card and the career need from a World whose battle just ended. */
export function snapshotSortie(world: World): SortieSnapshot {
  const s = world.stats;
  return {
    win: world.status.win,
    endAt: world.status.endAt,
    stats: { ...s, enemyQueue: [...s.enemyQueue], killsBy: { ...s.killsBy } },
    enemiesLeft: world.enemiesLeft,
    rating: rateSortie(world),
    releaseCharge: world.player?.releaseCharge ?? 0,
  };
}
