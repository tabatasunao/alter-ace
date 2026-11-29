import type { JsonStore } from './jsonStore';
import type { Loadout } from './loadout';

/** Where the last loadout is remembered. */
export type LoadoutStore = JsonStore<Loadout>;
