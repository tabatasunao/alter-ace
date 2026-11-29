/**
 * Runs a timed straight move's clock down by `dt` and returns how many seconds it moves this step:
 * all of `dt`, or on its last step only what was left, so the move ends exactly its distance away
 * at any frame rate. Used by the ace's dash, saber lunge and jolt, and the AI saber's glides.
 */
export function advanceMotion(m: { remaining: number }, dt: number): number {
  const t = Math.max(0, Math.min(dt, m.remaining));
  m.remaining -= dt;
  return t;
}
