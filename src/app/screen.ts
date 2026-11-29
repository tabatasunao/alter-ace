import type { InputMode } from '../input/commands';

/**
 * Where the player is: the hangar (with its skirmish behind it), the launch sequence, the battle
 * (running or paused), the sortie over before the result card, or the result card.
 */
export type Screen = 'hangar' | 'launch' | 'battle' | 'paused' | 'ended' | 'result';

const MODES: Readonly<Record<Screen, InputMode>> = {
  hangar: 'menu',
  launch: 'launch',
  battle: 'playing',
  paused: 'paused',
  ended: 'ended',
  result: 'result',
};

/** What input does on a screen; the options card, open over the hangar or the pause card, takes the keys. */
export function inputModeFor(screen: Screen, optionsOpen: boolean): InputMode {
  return optionsOpen ? 'options' : MODES[screen];
}
