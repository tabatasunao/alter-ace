/** How a sortie starts: a normal one, the tutorial mission, or the first mission that follows it. */
export type SortieMode = 'battle' | 'tutorial' | 'afterTutorial';

/**
 * Whether the result card offers Sortie again. Not after the first mission: Sortie again would
 * start a normal sortie, not the first mission, so the player goes back to the hangar instead.
 */
export function offersSortieAgain(mode: SortieMode): boolean {
  return mode !== 'afterTutorial';
}
