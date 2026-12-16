import { arenaNotebook } from './arenaNotebook.ts';
import { brainLab } from './brainLab.ts';
import { kanjiHarbor } from './kanjiHarbor.ts';
import type { DecorBuilder, DecorKind } from './kit.ts';
import { kringelShop } from './kringelShop.ts';
import { meloCity } from './meloCity.ts';
import { metaMap } from './metaMap.ts';
import { partyScreen } from './partyScreen.ts';
import { placeholders } from './placeholders.ts';
import { pokeCamp } from './pokeCamp.ts';
import { moneyPool } from './moneyPool.ts';
import { runningTrack } from './runningTrack.ts';

export { disposeDecor, SLICE_INNER, SLICE_OUTER } from './kit.ts';

/**
 * Every value of `scene.decor` maps to one builder. Placeholders are generic; bespoke decors
 * (one per project, in their own file) are registered here under their own name.
 */
export const decorBuilders: Record<DecorKind, DecorBuilder> = {
  ...placeholders,
  'kanji-harbor': kanjiHarbor,
  'melo-city': meloCity,
  'poke-camp': pokeCamp,
  'meta-map': metaMap,
  'party-screen': partyScreen,
  'kringel-shop': kringelShop,
  'brain-lab': brainLab,
  'running-track': runningTrack,
  'money-pool': moneyPool,
  'arena-notebook': arenaNotebook,
};
