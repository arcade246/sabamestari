// Vain omalla koneella olevat lisät kansiosta local. Kansio ei ole Gitissä, joten GitHubin rakentamassa pelissä niitä ei ole.
import { addFree } from './plans.ts';

type Extras = { tactic?: { name: string; info: string }; homeNet?: boolean; league?: boolean; ownStar?: number };
const extras = Object.values(import.meta.glob<Extras>('../local/*.ts', { eager: true }))[0];
if (extras?.tactic) addFree(extras.tactic.name, extras.tactic.info);
/** Näkyykö Kotiverkossa-kaksinpeli. */
export const HOME_NET = extras?.homeNet === true;
/** Näkyykö päävalikossa erillinen Sarja. Ura käyttää samaa sarjakoodia ja näkyy aina. */
export const LEAGUE = extras?.league === true;
/** Paikka, jonka hyökkääjä saa neljä tähteä, kun oman joukkueen tähdet arvotaan uudelleen. */
export const OWN_STAR = extras?.ownStar;
