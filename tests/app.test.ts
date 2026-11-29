import { afterEach, describe, expect, it, vi } from 'vitest';
import { FATAL_FRAMES, GameLoop } from '../src/app/GameLoop';
import { VariableStep } from '../src/core/timestep';
import { inputModeFor } from '../src/app/screen';
import { SeededRandom } from '../src/core/random';
import { defaultKeys } from '../src/game/settings';
import { KeyMap } from '../src/input/keymap';
import { createTutorialWorld } from '../src/sim/scenarios';
import { tutorialKeyPrompt, tutorialObjective, tutorialStageCount, type KeyPresses } from '../src/ui/TutorialOverlay';
import { loadTestCatalog, setup, VIEWPORT } from './helpers';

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

describe('screens', () => {
  it('give each screen its input mode; the options card takes the keys over any screen', () => {
    expect(inputModeFor('hangar', false)).toBe('menu');
    expect(inputModeFor('launch', false)).toBe('launch');
    expect(inputModeFor('battle', false)).toBe('playing');
    expect(inputModeFor('paused', false)).toBe('paused');
    expect(inputModeFor('ended', false)).toBe('ended');
    expect(inputModeFor('result', false)).toBe('result');
    expect(inputModeFor('hangar', true)).toBe('options');
    expect(inputModeFor('paused', true)).toBe('options');
  });
});

describe('tutorial overlay', () => {
  const catalog = loadTestCatalog();
  const keys = new KeyMap(defaultKeys(catalog.loadout.slots), catalog.aimModes.map((m) => m.key));

  function rig(stage: number) {
    const world = createTutorialWorld(catalog, new SeededRandom(1), setup(catalog), VIEWPORT);
    const t = world.tutorial!;
    t.index = stage;
    t.begun = true;
    const presses: { key: string; at: number }[] = [];
    const keyboard: KeyPresses = {
      pressedRecently: (key, ms, now = 0) => presses.some((p) => p.key === key && now - p.at < ms),
      get lastPress() {
        return presses.at(-1) ?? null;
      },
    };
    let touch = false;
    const inputs = { keys: () => keys, keyboard, viewport: () => VIEWPORT, touch: () => touch };
    return { world, presses, inputs, setTouch: (on: boolean) => (touch = on) };
  }

  it('shows the stage keys as caps under the ace, lit just after a press', () => {
    const { world, presses, inputs } = rig(0);
    const P = world.player!;
    world.camera.x = P.x;
    world.camera.y = P.y;
    presses.push({ key: 'w', at: 1000 });
    const prompt = tutorialKeyPrompt(world, inputs, 1100)!;
    expect(prompt.cross).toBe(true);
    expect(prompt.caps.map((c) => c.label)).toEqual(['W', 'A', 'S', 'D']);
    expect(prompt.caps.map((c) => c.on)).toEqual([true, false, false, false]);
    expect(prompt.pressed).toEqual({ label: 'W', match: true });
    expect(prompt.x).toBe(VIEWPORT.width / 2);
    expect(prompt.y).toBeGreaterThan(VIEWPORT.height / 2);
    expect(tutorialKeyPrompt(world, inputs, 5000)!.pressed).toBeNull();
    const count = tutorialStageCount(world, VIEWPORT);
    expect(count === null || count.y < VIEWPORT.height / 2).toBe(true);
  });

  it('expands the hardpoint keys, and uses the touch wording without caps on touch screens', () => {
    const { world, inputs, setTouch } = rig(3);
    const objective = tutorialObjective(world, keys, false)!;
    expect(objective.step).toBe(4);
    expect(objective.keys).toEqual(world.player!.slots.map((_, i) => String(i + 1)));
    setTouch(true);
    expect(tutorialObjective(world, keys, true)!.keys).toEqual([]);
    expect(tutorialObjective(world, keys, true)!.text.key).not.toBe(objective.text.key);
    expect(tutorialKeyPrompt(world, inputs, 0)).toBeNull();
  });
});
