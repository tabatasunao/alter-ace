import { describe, expect, it, vi } from 'vitest';
import { defaultKeys, defaultSettings, playVolumes, rebind, sanitizeSettings, unmuteOnVolumeChange } from '../src/game/settings';
import type { CommandSink, InputMode } from '../src/input/commands';
import { KeyboardInput } from '../src/input/KeyboardInput';
import { KeyMap, keyLabel } from '../src/input/keymap';
import { keyOf } from '../src/input/keys';
import { SAVE_DELAY_MS, SettingsController } from '../src/app/SettingsController';
import { PlayerCommands } from '../src/sim/PlayerCommands';
import { arena, loadTestCatalog } from './helpers';

const AIM_KEYS = ['5', '6', '7', '8', '9', '0'];

describe('settings', () => {
  it('fall back to the defaults for anything storage got wrong', () => {
    expect(sanitizeSettings(null, 4)).toEqual(defaultSettings(4));
    expect(sanitizeSettings('junk', 4)).toEqual(defaultSettings(4));
    const s = sanitizeSettings({ shake: 7, flash: -1, hudScale: 2, keys: { dash: [3, 'k'], release: 'space' } }, 4);
    expect(s.shake).toBe(1);
    expect(s.flash).toBe(0);
    expect(s.hudScale).toBe(1);
    expect(s.keys.dash).toEqual(['k']);
    expect(s.keys.release).toEqual([' ']); // not a list: default kept
  });

  it('mute silences both volumes and keeps them; moving a volume unmutes', () => {
    const s = defaultSettings(4);
    expect(sanitizeSettings({ muted: 'yes' }, 4).muted).toBe(false);
    const muted = sanitizeSettings({ ...s, muted: true }, 4);
    expect(playVolumes(muted)).toEqual({ sfx: 0, music: 0 });
    expect(playVolumes({ ...muted, muted: false })).toEqual({ sfx: s.sfx, music: s.music });
    expect(unmuteOnVolumeChange(muted, { ...muted, music: 0.25 }).muted).toBe(false);
    expect(unmuteOnVolumeChange(muted, { ...muted, shake: 0.5 }).muted).toBe(true);
  });

  it('keep a key on the first action that names it, two keys at most', () => {
    const s = sanitizeSettings({ keys: { up: ['w', 'arrowup', 'i'], dash: ['w', 'k'] } }, 4);
    expect(s.keys.up).toEqual(['w', 'arrowup']);
    expect(s.keys.dash).toEqual(['k']);
    // An action missing from storage keeps its defaults, minus keys already taken.
    const t = sanitizeSettings({ keys: { up: ['shift'] } }, 4);
    expect(t.keys.dash).toEqual([]);
  });

  it('rebinding takes the key from the action that had it', () => {
    const keys = defaultKeys(4);
    const a = rebind(keys, 'dash', 0, ' ');
    expect(a.dash).toEqual([' ']);
    expect(a.release).toEqual([]);
    expect(keys.dash).toEqual(['shift']); // unchanged
    const b = rebind(a, 'dash', 1, 'k');
    expect(b.dash).toEqual([' ', 'k']);
    expect(rebind(b, 'dash', 0, null).dash).toEqual(['k']);
    expect(rebind(b, 'dash', 0, 'j').dash).toEqual(['j', 'k']);
  });
});

describe('settings controller', () => {
  it('applies every change at once and saves once the changes stop', () => {
    vi.useFakeTimers();
    try {
      const catalog = loadTestCatalog();
      const store = { load: () => null, save: vi.fn() };
      const c = new SettingsController(store, () => catalog);
      for (const sfx of [0.1, 0.2, 0.3]) c.change({ ...c.settings, sfx }, false);
      expect(c.settings.sfx).toBe(0.3);
      expect(store.save).not.toHaveBeenCalled();
      vi.advanceTimersByTime(SAVE_DELAY_MS);
      expect(store.save).toHaveBeenCalledTimes(1);
      expect(store.save.mock.calls[0]![0].sfx).toBe(0.3);
      c.change({ ...c.settings, music: 0.25 }, false);
      c.flush();
      c.flush();
      expect(store.save).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(SAVE_DELAY_MS);
      expect(store.save).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('key map', () => {
  it('labels keys the way the HUD shows them', () => {
    expect(keyLabel(' ')).toBe('Space');
    expect(keyLabel('arrowleft')).toBe('←');
    expect(keyLabel('q')).toBe('Q');
    expect(keyLabel('pagedown')).toBe('Pagedown');
    const map = new KeyMap(rebind(defaultKeys(4), 'dash', 0, null), AIM_KEYS);
    expect(map.label('release')).toBe('Space');
    expect(map.label('dash')).toBe('–');
    expect(map.labels('up')).toEqual(['W', '↑']);
  });

  it('looks up moves, hardpoints and aim keys; a bound key beats a data aim key', () => {
    const map = new KeyMap(rebind(defaultKeys(4), 'reload', 0, '5'), AIM_KEYS);
    expect(map.move('arrowleft')).toEqual([-1, 0]);
    expect(map.move('q')).toBeNull();
    expect(map.slot('3')).toBe(2);
    expect(map.slot('q')).toBe(-1);
    expect(map.aim('6')).toBe(1);
    expect(map.aim('5')).toBe(-1);
    expect(map.action('5')).toBe('reload');
  });
});

describe('keyboard flow', () => {
  function rig(mode: InputMode, keys = defaultKeys(4)) {
    const handlers: Record<string, (e: unknown) => void> = {};
    const target = { addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn) } as unknown as Window;
    const state = { mode };
    const sink = {
      inputMode: () => state.mode,
      selectSlot: vi.fn(),
      setAimIndex: vi.fn(),
      cycleAim: vi.fn(),
      dash: vi.fn(),
      superRelease: vi.fn(),
      reload: vi.fn(),
      zoomBy: vi.fn(),
      togglePause: vi.fn(),
      confirm: vi.fn(),
      back: vi.fn(),
    } satisfies CommandSink;
    const input = new KeyboardInput(sink, () => new KeyMap(keys, AIM_KEYS), target);
    const prevented: string[] = [];
    const press = (key: string, repeat = false, mods: { ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean; code?: string; isComposing?: boolean } = {}) =>
      handlers.keydown!({ key, repeat, target: null, ...mods, preventDefault: () => prevented.push(key) });
    return { sink, state, input, press, handlers, prevented };
  }

  it('launches from the hangar with Enter or Space', () => {
    const { sink, press } = rig('menu');
    press('Enter');
    press(' ');
    press(' ', true);
    press('Shift');
    expect(sink.confirm).toHaveBeenCalledTimes(2);
    expect(sink.dash).not.toHaveBeenCalled();
  });

  it('after a sortie, before the result card, Esc goes back and a skip key confirms; held keys do nothing', () => {
    const { sink, press } = rig('ended');
    press('x');
    press(' ');
    press(' ', true);
    press('Escape');
    expect(sink.confirm).toHaveBeenCalledTimes(2);
    expect(sink.back).toHaveBeenCalledTimes(1);
    expect(sink.togglePause).not.toHaveBeenCalled();
  });

  it('ignores modifier, Tab, function and media keys and system shortcuts when skipping ahead', () => {
    for (const mode of ['ended', 'launch'] as const) {
      const { sink, press, prevented } = rig(mode);
      for (const key of ['Alt', 'Control', 'Shift', 'Meta', 'Tab', 'F5', 'AudioVolumeUp', 'MediaPlayPause', 'CapsLock', 'Dead', 'Process']) press(key);
      press('r', false, { ctrlKey: true });
      press('Tab', false, { altKey: true });
      press('Escape', false, { metaKey: true });
      expect(sink.confirm, mode).not.toHaveBeenCalled();
      expect(sink.back, mode).not.toHaveBeenCalled();
      expect(prevented, mode).toEqual([]);
      press('Enter');
      expect(sink.confirm, mode).toHaveBeenCalledTimes(1);
    }
    const { sink, press } = rig('launch');
    press('Escape');
    expect(sink.confirm).toHaveBeenCalledTimes(1);
    expect(sink.back).not.toHaveBeenCalled();
  });

  it('on the result card, only Space or Enter sorties again and Esc goes back', () => {
    const { sink, press, prevented } = rig('result');
    for (const key of ['x', 'Alt', 'Tab', 'Shift', 'F5', 'w', 'ArrowUp']) press(key);
    press('Enter', false, { altKey: true });
    expect(sink.confirm).not.toHaveBeenCalled();
    expect(prevented).toEqual([]);
    press(' ');
    press('Enter');
    press('Enter', true);
    press('Escape');
    expect(sink.confirm).toHaveBeenCalledTimes(2);
    expect(sink.back).toHaveBeenCalledTimes(1);
  });

  it('reads keys behind an input method from the physical key, and releases a key by its physical key', () => {
    expect(keyOf('Process', 'KeyW')).toBe('w');
    expect(keyOf('Unidentified', 'Digit3')).toBe('3');
    expect(keyOf('Process', 'Space')).toBe(' ');
    expect(keyOf('Process', 'ShiftLeft')).toBe('shift');
    expect(keyOf('Process', 'F13')).toBe('process');
    expect(keyOf('A', 'KeyQ')).toBe('a'); // a real key wins over the physical position (AZERTY)
    const keys = rebind(defaultKeys(4), 'right', 0, '.');
    const { sink, input, press, handlers } = rig('playing', keys);
    press('Process', false, { code: 'KeyS' });
    expect(input.read()).toEqual({ x: 0, y: 1 });
    handlers.keyup!({ key: 'Process', code: 'KeyS' });
    expect(input.read()).toEqual({ x: 0, y: 0 });
    press('Process', false, { code: 'Digit2' });
    expect(sink.selectSlot).toHaveBeenCalledWith(1);
    // Shift went down in between: '.' was pressed, '>' comes up.
    press('.', false, { code: 'Period' });
    expect(input.read()).toEqual({ x: 1, y: 0 });
    expect(input.pressedRecently('.', 0)).toBe(true);
    handlers.keyup!({ key: '>', code: 'Period' });
    expect(input.read()).toEqual({ x: 0, y: 0 });
    press('r', false, { isComposing: true });
    expect(sink.reload).not.toHaveBeenCalled();
  });

  it('leaves browser shortcuts to the browser during play, but a bound modifier key still works', () => {
    const keys = rebind(defaultKeys(4), 'dash', 0, 'control');
    const { sink, input, press, prevented } = rig('playing', keys);
    press('r', false, { ctrlKey: true });
    press('d', false, { ctrlKey: true });
    press('1', false, { altKey: true });
    press('p', false, { metaKey: true });
    expect(sink.reload).not.toHaveBeenCalled();
    expect(sink.selectSlot).not.toHaveBeenCalled();
    expect(sink.togglePause).not.toHaveBeenCalled();
    expect(input.read()).toEqual({ x: 0, y: 0 });
    expect(prevented).toEqual([]);
    press('Control', false, { ctrlKey: true });
    expect(sink.dash).toHaveBeenCalledTimes(1);
    press('r');
    expect(sink.reload).toHaveBeenCalledTimes(1);
  });

  it('leaves keys to the options card while it is open', () => {
    const { sink, press } = rig('options');
    press('Escape');
    press(' ');
    expect(sink.togglePause).not.toHaveBeenCalled();
    expect(sink.superRelease).not.toHaveBeenCalled();
  });

  it('follows rebound keys in battle, and only pause works while paused', () => {
    const keys = rebind(defaultKeys(4), 'dash', 0, 'k');
    const { sink, state, input, press, handlers } = rig('playing', keys);
    press('Shift');
    press('k');
    expect(sink.dash).toHaveBeenCalledTimes(1);
    press('d');
    expect(input.read()).toEqual({ x: 1, y: 0 });
    handlers.keyup!({ key: 'd' });
    state.mode = 'paused';
    press('k');
    press('Escape');
    expect(sink.dash).toHaveBeenCalledTimes(1);
    expect(sink.togglePause).toHaveBeenCalledTimes(1);
  });
});

describe('denied actions', () => {
  const catalog = loadTestCatalog();

  it('report a dash on cooldown and a release before the gauge is full', () => {
    const world = arena(catalog);
    const denied: string[] = [];
    world.events.on('actionDenied', ({ action }) => denied.push(action));
    const P = world.player!;
    const commands = new PlayerCommands(world);
    P.dashCd = 1;
    commands.dash();
    P.releaseCharge = 0.5;
    commands.superRelease();
    expect(denied).toEqual(['dash', 'release']);
    P.releaseCharge = 1;
    commands.superRelease();
    expect(P.release).toBeTruthy();
    expect(denied).toHaveLength(2);
  });
});
