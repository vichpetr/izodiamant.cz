// Oslovení „Dobrý den, pane Nováku,“ ze jména kontaktu. AI určí, zda jde o muže, ženu,
// titul nebo firmu; tvar příjmení skládá kód, protože model chyboval („pane Ďurovci“)
// a měnil diakritiku („Horinek“ → „Horínku“). Relativní importy, žádné `@/` aliasy.

import { DEFAULT_SALUTATION, normalizeSalutation } from './reviews';

const VOWELS = 'aáeéěiíoóuúůyý';
const IRREGULAR: Record<string, string> = { švec: 'ševče', kadlec: 'kadleci', král: 'králi' };
const DROPS_E_BEFORE_L = new Set(['havel', 'pavel', 'karel', 'orel', 'kozel']);
const SOFTENED: Record<string, string> = { ď: 'di', ť: 'ti', ň: 'ni' };
const TITLE = /^(inženýre|inženýrko|doktore|doktorko|magistře|magistro|profesore|profesorko|docente|docentko|bakaláři|bakalářko|architekte|architektko|starosto|starostko)$/i;

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Jde z -ek / -ec vypustit e? „Vlček“ → „Vlčku“ ano, „Bek“ → „Beku“ ne. */
const dropsE = (stem: string) => stem.length >= 3 || [...stem].some((c) => VOWELS.includes(c));

/** „marinakova“ i „NOVÁK“ → velké první písmeno; smíšený zápis se nemění. */
function capitalize(word: string): string {
  if (word !== word.toLowerCase() && word !== word.toUpperCase()) return word;
  return word.toLowerCase().replace(/(^|-)(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());
}

/** 5. pád mužského příjmení; diakritika kmene zůstává tak, jak je zapsaná. */
export function surnameVocative(surname: string): string {
  const word = capitalize(surname);
  const low = word.toLowerCase();
  const cut = (n: number) => word.slice(0, -n);
  const last = low.slice(-1);

  if (IRREGULAR[low]) return capitalize(IRREGULAR[low]);
  if (last === 'a') return `${cut(1)}o`;
  if (VOWELS.includes(last)) return word;
  if (low.endsWith('ek') && dropsE(low.slice(0, -2))) return `${cut(2)}ku`;
  if (low.endsWith('ec') && dropsE(low.slice(0, -2))) return `${cut(2)}če`;
  // „Vaněk“ → „Vaňku“: s ě zmizí i měkčení, přejde na souhlásku.
  const soft = low.match(/([dtn])ě([kc])$/);
  if (soft && dropsE(low.slice(0, -2))) return cut(3) + { d: 'ď', t: 'ť', n: 'ň' }[soft[1] as 'd' | 't' | 'n'] + (soft[2] === 'k' ? 'ku' : 'če');
  if (DROPS_E_BEFORE_L.has(low)) return `${cut(2)}le`;
  if (/(k|g|h|ch)$/.test(low)) return `${word}u`;
  if (/[^aáeéěiíoóuúůyý]r$/.test(low)) return `${cut(1)}ře`;
  if (SOFTENED[last]) return cut(1) + SOFTENED[last];
  if (/[cčjřsšxzž]$/.test(low)) return `${word}i`;
  return `${word}e`;
}

function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
}

/**
 * Opraví návrh AI podle zapsaného jména. Titul a obecné „Dobrý den,“ nechá být; příjmení,
 * které ve jméně není, nahradí obecným oslovením.
 */
export function correctSalutation(name: string, suggested: string | null): string | null {
  const value = normalizeSalutation(suggested);
  const match = value?.match(/^Dobrý den, (pane|paní) (.+),$/);
  if (!value || !match) return value;
  const [, address, rest] = match;
  const proposed = rest.split(' ');
  if (TITLE.test(proposed[0])) return value;

  const wanted = fold(proposed[proposed.length - 1]);
  const best = name
    .split(/[\s,;()]+/)
    .filter((w) => /^\p{L}[\p{L}'’-]+$/u.test(w))
    .map((word) => ({ word, score: Math.max(commonPrefix(fold(word), wanted), commonPrefix(fold(surnameVocative(word)), wanted)) }))
    .reduce<{ word: string; score: number } | null>((a, b) => (a && a.score > b.score ? a : b), null);
  if (!best || best.score < Math.min(3, fold(best.word).length - 1)) return DEFAULT_SALUTATION;
  return `Dobrý den, ${address} ${address === 'pane' ? surnameVocative(best.word) : capitalize(best.word)},`;
}
