import { textKeys } from '../data/textKeys';
import { slotAction, type ActionId } from '../game/settings';
import { keyLabel, type KeyMap } from '../input/keymap';
import type { Player } from '../sim/entities';
import { currentStage, stageCount } from '../sim/tutorial';
import type { World } from '../sim/World';
import type { KeyPrompt, KeyPromptView, StageCount } from './KeyPromptView';
import type { Objective, ObjectiveView } from './ObjectiveView';

/** The tutorial key prompt: a cap stays lit this long after its key is pressed; the last key pressed shows this long; gap under the ace (px). */
const KEY_LIT_MS = 220;
const KEY_PRESSED_MS = 900;
const KEY_PROMPT_GAP = 26;
/** Gap between the top of the ace and the tutorial step's count (px). */
const STAGE_COUNT_GAP = 22;

/** The keyboard as the key prompt reads it (KeyboardInput). */
export interface KeyPresses {
  pressedRecently(key: string, ms: number, now?: number): boolean;
  readonly lastPress: { readonly key: string; readonly at: number } | null;
}

/** What the overlay reads besides the World. */
export interface TutorialInputs {
  readonly keys: () => KeyMap;
  readonly keyboard: KeyPresses;
  /** The canvas size in CSS pixels. */
  readonly viewport: () => { readonly width: number; readonly height: number };
  /** Whether the player uses a touch screen (touch wording, no key caps). */
  readonly touch: () => boolean;
}

/** The actions a stage's keys name: 'slots' stands for every hardpoint the ace carries. */
function stageActions(keys: readonly string[], P: Player): ActionId[] {
  // Validation guarantees every stage key is an action id or 'slots'.
  return keys.flatMap((k): ActionId[] => (k === 'slots' ? P.slots.map((_, i) => slotAction(i)) : [k]));
}

/** Where the ace is on screen (CSS pixels) and its drawn size. */
function aceOnScreen(world: World, P: Player, viewport: { width: number; height: number }): { x: number; y: number; size: number } {
  const z = world.camera.zoom;
  return { x: viewport.width / 2 + (P.x - world.camera.x) * z, y: viewport.height / 2 + (P.y - world.camera.y) * z, size: P.size * z };
}

/** The tutorial objective for the HUD, with the current keys (touch screens: the touch wording). */
export function tutorialObjective(world: World, keys: KeyMap, touch: boolean): Objective | null {
  const t = world.tutorial;
  const P = world.player;
  if (!t || !P) return null;
  const stage = currentStage(t);
  // Once the control is used, a stage with an after-text shows it, without key caps.
  const after = t.used && !!stage.afterText && !!stage.afterTouchText;
  const labels = touch || after ? [] : stageActions(stage.keys, P).map((a) => keys.label(a));
  const text = after
    ? touch
      ? { key: textKeys.tutorialAfterTouchText(stage.id), fallback: stage.afterTouchText! }
      : { key: textKeys.tutorialAfterText(stage.id), fallback: stage.afterText! }
    : touch
      ? { key: textKeys.tutorialTouchText(stage.id), fallback: stage.touchText }
      : { key: textKeys.tutorialText(stage.id), fallback: stage.text };
  return { step: Math.min(t.index, t.stages.length - 1) + 1, total: t.stages.length, text, keys: labels, done: t.clearedAt >= 0 };
}

/** The tutorial step's count over the ace (also on touch screens, and once the step is cleared). */
export function tutorialStageCount(world: World, viewport: { width: number; height: number }): StageCount | null {
  const t = world.tutorial;
  const P = world.player;
  const c = t && P && t.begun ? stageCount(t) : null;
  if (!c || !P) return null;
  const ace = aceOnScreen(world, P, viewport);
  return { x: ace.x, y: ace.y - ace.size * 0.5 - STAGE_COUNT_GAP, ...c };
}

/**
 * The tutorial's big key caps just under the ace: the keys the stage asks for (lit while held or
 * just pressed) and the key last pressed. None on touch screens, between stages, or once a stage
 * has moved on to its after-text.
 */
export function tutorialKeyPrompt(world: World, inputs: TutorialInputs, now: number): KeyPrompt | null {
  const t = world.tutorial;
  const P = world.player;
  if (!t || !P || t.clearedAt >= 0 || world.status.over || inputs.touch()) return null;
  const stage = currentStage(t);
  if (t.used && stage.afterText) return null;
  const actions = stageActions(stage.keys, P);
  if (actions.length === 0) return null;
  const keys = inputs.keys();
  const keyboard = inputs.keyboard;
  const bound = (a: ActionId) => keys.bindings[a] ?? [];
  // A control that is recharging shows grey, filling up as it charges (the dash).
  const charge = (a: ActionId) => (a === 'dash' && P.dashCd > 0 ? 1 - P.dashCd / P.frame.dashCd : null);
  const caps = actions.map((a) => ({
    label: keys.label(a),
    on: bound(a).some((k) => keyboard.pressedRecently(k, KEY_LIT_MS, now)),
    charge: charge(a),
  }));
  const last = keyboard.lastPress;
  const pressed =
    last && now - last.at < KEY_PRESSED_MS ? { label: keyLabel(last.key), match: actions.some((a) => bound(a).includes(last.key)) } : null;
  const ace = aceOnScreen(world, P, inputs.viewport());
  return { x: ace.x, y: ace.y + ace.size * 0.5 + KEY_PROMPT_GAP, caps, cross: stage.keys.join() === 'up,left,down,right', pressed };
}

/**
 * The tutorial's on-screen guidance, drawn each frame while the HUD shows: the objective strip,
 * the key caps under the ace and the step's count over it. Outside the tutorial it draws nothing.
 */
export class TutorialOverlay {
  constructor(
    private readonly objective: ObjectiveView,
    private readonly keyPrompt: KeyPromptView,
    private readonly inputs: TutorialInputs,
  ) {}

  update(world: World): void {
    this.objective.render(tutorialObjective(world, this.inputs.keys(), this.inputs.touch()));
    this.keyPrompt.render(tutorialKeyPrompt(world, this.inputs, performance.now()));
    this.keyPrompt.renderCount(tutorialStageCount(world, this.inputs.viewport()));
  }

  /** Clears all three (a new sortie starts). */
  clear(): void {
    this.objective.render(null);
    this.keyPrompt.render(null);
    this.keyPrompt.renderCount(null);
  }
}
