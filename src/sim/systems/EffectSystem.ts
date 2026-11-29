import type { System } from '../System';
import type { World } from '../World';

/** Share of its speed debris keeps per 1/60 s (scaled to the step, so the slowdown is the same at any frame rate). */
const DEBRIS_DRAG = 0.94;

/** Ages visual effects, drifts debris, and drops expired effects. */
export class EffectSystem implements System {
  readonly duringFreeze = true;

  update(world: World, dt: number): void {
    const fx = world.fx;
    const drag = Math.pow(DEBRIS_DRAG, dt * 60);
    let kept = 0;
    for (let i = 0; i < fx.length; i++) {
      const f = fx[i]!;
      f.t += dt;
      if (f.type === 'debris') {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vx *= drag;
        f.vy *= drag;
      }
      if (f.t < f.life) fx[kept++] = f;
    }
    fx.length = kept;
  }
}
