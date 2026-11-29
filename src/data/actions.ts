/**
 * The rebindable actions other than the hardpoints (`slot:1`…, one per hardpoint), in the order
 * the options list them: the hardpoint actions go between the two groups. The key bindings
 * (src/game/settings.ts) and the tutorial stages' `keys` (validate.ts) both name these ids.
 */
export const ACTIONS_BEFORE_SLOTS = ['up', 'down', 'left', 'right', 'dash', 'release'] as const;
export const ACTIONS_AFTER_SLOTS = ['aimPrev', 'aimNext', 'reload', 'pause', 'zoomIn', 'zoomOut'] as const;

/** Every rebindable action id except the hardpoint actions. */
export const ACTION_IDS: readonly string[] = [...ACTIONS_BEFORE_SLOTS, ...ACTIONS_AFTER_SLOTS];
