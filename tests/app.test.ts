import { afterEach, describe, expect, it, vi } from 'vitest';
import { FATAL_FRAMES, GameLoop } from '../src/app/GameLoop';
import { VariableStep } from '../src/core/timestep';

describe('game loop', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A loop whose frames run when `tick()` is called. */
  function rig(render: () => void) {
    let next: ((now: number) => void) | null = null;
    vi.stubGlobal('requestAnimationFrame', (fn: (now: number) => void) => {
      next = fn;
      return 1;
    });
    const errors: [unknown, boolean][] = [];
    const loop = new GameLoop(new VariableStep(0.05), () => {}, render, (err, fatal) => errors.push([err, fatal]));
    loop.start();
    let now = 0;
    const tick = () => {
      const fn = next;
      next = null;
      fn?.((now += 16));
    };
    return { tick, errors, requested: () => next !== null };
  }

  it('keeps running after a frame throws, and reports the first failure once', () => {
    let throwing = true;
    let frames = 0;
    const { tick, errors, requested } = rig(() => {
      frames++;
      if (throwing) throw new Error('boom');
    });
    tick();
    tick();
    tick();
    expect(requested()).toBe(true);
    throwing = false;
    tick();
    tick();
    expect(frames).toBe(5);
    expect(errors).toHaveLength(1);
    expect(errors[0]![1]).toBe(false);
  });

  it('reports a frame that keeps failing as fatal, once', () => {
    const { tick, errors } = rig(() => {
      throw new Error('boom');
    });
    for (let i = 0; i < FATAL_FRAMES * 3; i++) tick();
    expect(errors.map(([, fatal]) => fatal)).toEqual([false, true]);
  });
});
