import { msg, type Message } from '../sim/messages';
import type { World } from '../sim/World';
import type { SortieSnapshot } from './snapshot';

/** What a tip rule looks at: the battle (for its data), the sortie as it ended, and how an action's key is shown. */
export interface TipContext {
  readonly world: World;
  readonly sortie: SortieSnapshot;
  readonly key: (action: string) => string;
}

interface TipRule {
  readonly when: (c: TipContext) => boolean;
  readonly text: (c: TipContext) => Message;
}

/** Tips for a lost sortie, in priority order. The first rule that applies gives the tip. */
const DEFEAT_TIPS: readonly TipRule[] = [
  {
    when: ({ sortie }) => sortie.releaseCharge >= 1,
    text: ({ world, key }) => {
      const cut = Math.round((1 - world.catalog.battle.player.superRelease.damageTakenMul) * 100);
      return msg('tip.fullArms', { key: key('release'), cut });
    },
  },
  {
    when: ({ sortie }) => sortie.stats.dodges === 0,
    text: ({ key }) => msg('tip.dash', { key: key('dash') }),
  },
  {
    when: () => true,
    text: () => msg('tip.matchups'),
  },
];

/** The tip shown on the result card of a lost sortie. */
export function defeatTip(c: TipContext): Message {
  return DEFEAT_TIPS.find((t) => t.when(c))!.text(c);
}
