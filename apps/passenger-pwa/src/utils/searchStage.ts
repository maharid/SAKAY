/**
 * What the passenger is told while a driver is being found, from the DATABASE's own search state (get_dispatch_status, 20261108000001). Every sentence names a stage
 * the engine has really reached: "Expanding search area" only once it has gone to other TODAs or is widening, never on a timer of the app.
 *
 *   no answer yet                     Finding nearby drivers
 *   the previous driver gave it back  Looking for another available driver   (the stage below as the detail)
 *   own_toda                          Searching your TODA                     (the pickup area's TODA, nearest drivers first)
 *   all_todas / widening              Expanding search area                   (other TODAs nearby / farther from the pickup)
 *   a driver accepted                 Driver found!                           (the moment between the Accept and the trip screen: the search has ended, so it has
 *                                                                              no stage any more, and "Finding nearby drivers" must not come back for it)
 */
export type SearchStageKey = 'finding' | 'own_toda' | 'other_todas' | 'widening' | 'found';

export interface SearchStageInput {
  /** 'nearby' | 'widening' | 'ended' from the database; undefined before the first answer */
  phase?: string | null;
  scope?: 'own_toda' | 'all_todas' | null;
  todaName?: string | null;
  /** an accepted driver gave this booking back (the search runs again) */
  redispatched?: boolean;
  /** a driver accepted: the search is over and the trip screen is opening */
  found?: boolean;
}

export interface SearchStageText {
  key: SearchStageKey;
  title: string;
  detail: string;
}

export function searchStageKey(input: SearchStageInput): SearchStageKey {
  if (input.found) return 'found';
  if (input.phase === 'widening') return 'widening';
  if (input.scope === 'all_todas') return 'other_todas';
  if (input.scope === 'own_toda') return 'own_toda';
  return 'finding';
}

export function searchStageText(input: SearchStageInput, language: 'tl' | 'en' | string): SearchStageText {
  const tl = language === 'tl';
  const key = searchStageKey(input);
  const toda = input.todaName?.trim() || null;
  let title: string;
  let detail: string;
  switch (key) {
    case 'found':
      title = tl ? 'May drayber na!' : 'Driver found!';
      detail = tl ? 'Binubuksan ang biyahe mo...' : 'Opening your trip...';
      break;
    case 'own_toda':
      title = tl ? 'Hinahanap sa TODA mo' : 'Searching your TODA';
      detail = toda
        ? tl
          ? `Tinatanong ang mga drayber ng ${toda}, simula sa pinakamalapit.`
          : `Asking ${toda} drivers near your pickup, nearest first.`
        : tl
        ? 'Tinatanong ang mga drayber ng TODA na pinakamalapit sa pickup mo.'
        : 'Asking drivers of the TODA nearest your pickup, nearest first.';
      break;
    case 'other_todas':
      title = tl ? 'Pinalalawak ang paghahanap' : 'Expanding search area';
      detail = toda
        ? tl
          ? `Walang bakanteng drayber ng ${toda} sa malapit. Tinatanong na rin ang ibang TODA.`
          : `No ${toda} driver is free nearby. Asking drivers of other TODAs too.`
        : tl
        ? 'Tinatanong na rin ang mga drayber ng ibang TODA sa malapit.'
        : 'Asking drivers of other TODAs nearby too.';
      break;
    case 'widening':
      title = tl ? 'Pinalalawak ang paghahanap' : 'Expanding search area';
      detail = tl ? 'Wala pang tumanggap sa malapit. Naghahanap na sa mas malayo.' : 'No one nearby has accepted yet. Looking farther from your pickup.';
      break;
    default:
      title = tl ? 'Naghahanap ng drayber malapit sa iyo' : 'Finding nearby drivers';
      detail = tl ? 'Sinusuri ang pinakamalapit na terminal ng TODA.' : 'Checking the nearest TODA terminal.';
  }
  if (input.redispatched && key !== 'found') title = tl ? 'Naghahanap ng ibang bakanteng drayber' : 'Looking for another available driver';
  return { key, title, detail };
}
