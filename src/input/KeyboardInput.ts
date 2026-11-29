import { clamp, type Point } from '../core/math';
import type { MoveInput } from '../sim/input';
import type { CommandSink } from './commands';
import type { KeyMap } from './keymap';
import { isSkipKey, isSystemShortcut, keyOf, resultKeyAction, type KeyPress } from './keys';

const ZOOM_STEP = 1.15;

/** Whether a key event comes from a control that handles Enter and Space itself. */
function onControl(target: EventTarget | null): boolean {
  return typeof Element !== 'undefined' && target instanceof Element && !!target.closest('button, input, select, textarea, summary, a[href]');
}

/**
 * Keyboard: held movement keys feed MoveInput; other keys become commands through the current
 * key map. In the hangar, Enter or Space launches. During the launch sequence, and after a sortie
 * before the result card, a skip key (`isSkipKey`: not a modifier, Tab, function or media key)
 * skips ahead; after a sortie Esc goes back. On the result card Space or Enter sorties again and
 * Esc returns to the hangar; other keys are left to the page (Tab reaches the card's buttons).
 */
export class KeyboardInput implements MoveInput {
  /** Held keys: physical key (`code`) → the key it meant when pressed, so a key is released by the physical key even if Shift changed its character in between. */
  private readonly held = new Map<string, string>();
  /** When each key was last pressed during play (performance.now() ms), and the last key pressed. */
  private readonly pressedAt = new Map<string, number>();
  private last: { key: string; at: number } | null = null;

  constructor(
    private readonly sink: CommandSink,
    private readonly keys: () => KeyMap,
    target: Window = window,
  ) {
    target.addEventListener('keydown', (e) => this.onKeyDown(e));
    target.addEventListener('keyup', (e) => this.held.delete(e.code || keyOf(e.key)));
    target.addEventListener('blur', () => this.reset());
  }

  read(): Point {
    const map = this.keys();
    let x = 0;
    let y = 0;
    for (const k of this.held.values()) {
      const m = map.move(k);
      if (m) {
        x += m[0];
        y += m[1];
      }
    }
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
  }

  reset(): void {
    this.held.clear();
  }

  /** Whether `key` is held, or was pressed within the last `ms` (the tutorial's key prompt). */
  pressedRecently(key: string, ms: number, now = performance.now()): boolean {
    return this.isHeld(key) || now - (this.pressedAt.get(key) ?? -Infinity) < ms;
  }

  private isHeld(key: string): boolean {
    for (const k of this.held.values()) if (k === key) return true;
    return false;
  }

  /** The last key pressed during play, and when. */
  get lastPress(): { readonly key: string; readonly at: number } | null {
    return this.last;
  }

  private onKeyDown(e: KeyboardEvent): void {
    const mode = this.sink.inputMode();
    // Keys typed into an input method's composition are text, not commands.
    if (mode === 'options' || e.isComposing) return;
    const k = keyOf(e.key, e.code);
    if (mode === 'menu') {
      if ((k === 'enter' || k === ' ') && !e.repeat && !onControl(e.target)) {
        e.preventDefault();
        this.sink.confirm();
      }
      return;
    }
    const press: KeyPress = { key: k, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey };
    if (mode === 'launch' || mode === 'ended') {
      if (e.repeat || !isSkipKey(press)) return;
      e.preventDefault();
      if (mode === 'ended' && k === 'escape') this.sink.back();
      else this.sink.confirm();
      return;
    }
    if (mode === 'result') {
      // A focused button handles its own Enter and Space.
      const act = e.repeat ? null : resultKeyAction(press);
      if (!act || (act === 'confirm' && onControl(e.target))) return;
      e.preventDefault();
      if (act === 'back') this.sink.back();
      else this.sink.confirm();
      return;
    }

    // Ctrl+R reloads the page, not the weapon.
    if (isSystemShortcut(press)) return;
    if (!e.repeat) {
      const now = performance.now();
      this.pressedAt.set(k, now);
      this.last = { key: k, at: now };
    }
    const map = this.keys();
    const action = map.action(k);
    if (action || map.aim(k) >= 0) e.preventDefault();
    if (action === 'pause') return this.sink.togglePause();
    if (mode === 'paused') return;
    if (map.move(k)) {
      this.held.set(e.code || k, k);
      return;
    }
    if (e.repeat) return;

    const slot = map.slot(k);
    if (slot >= 0) return this.sink.selectSlot(slot);
    const aim = map.aim(k);
    if (aim >= 0) return this.sink.setAimIndex(aim);
    switch (action) {
      case 'aimPrev':
        return this.sink.cycleAim(-1);
      case 'aimNext':
        return this.sink.cycleAim(1);
      case 'dash':
        return this.sink.dash();
      case 'release':
        return this.sink.superRelease();
      case 'reload':
        return this.sink.reload();
      case 'zoomIn':
        return this.sink.zoomBy(ZOOM_STEP);
      case 'zoomOut':
        return this.sink.zoomBy(1 / ZOOM_STEP);
    }
  }
}
