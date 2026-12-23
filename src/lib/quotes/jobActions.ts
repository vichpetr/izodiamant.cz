// Co jde se zakázkou udělat. Jeden seznam pro všechna místa správy (Dnes, Zakázky, detail
// zakázky, nabídka, zákazník), první akce je hlavní tlačítko. Relativní importy.

import type { JobSummary } from './jobList';
import { ACTIVE_STAGES } from './pipeline';

export type JobActionKey =
  | 'odpovedet' | 'pripomenout' | 'termin' | 'realizace' | 'podekovat' | 'nabidka' | 'nabidka_nova' | 'email' | 'vyrizeno'
  | 'poznamka' | 'odlozit' | 'ztraceno' | 'uzavrit' | 'hodnotil' | 'sloucit' | 'otevrit' | 'splneno' | 'reklamace';

export interface JobAction {
  key: JobActionKey;
  label: string;
  danger?: boolean;
}

export type JobActionInput = Pick<JobSummary, 'stage' | 'waiting' | 'next_step' | 'next_step_at' | 'quote_id' | 'quote_status' | 'customer_id' | 'customer_jobs'>;

export function jobActions(job: JobActionInput): JobAction[] {
  const active = (ACTIVE_STAGES as readonly string[]).includes(job.stage);
  const waiting = job.waiting === 1;
  const planned = job.stage === 'realizace';
  const sent = job.stage === 'odeslano' || job.stage === 'jednani';
  const preparing = job.stage === 'poptavka' || job.stage === 'podklady' || job.stage === 'nabidka' || job.stage === 'dotaz';
  const hasDate = planned && !!job.next_step_at;
  const out: JobAction[] = [];
  const add = (when: boolean, key: JobActionKey, label: string, danger = false) => {
    if (when) out.push({ key, label, ...(danger ? { danger } : {}) });
  };

  add(waiting, 'odpovedet', 'Odpovědět');
  add(sent && job.quote_id !== null && job.quote_status === 'odeslano', 'pripomenout', 'Připomenout nabídku');
  add(job.stage === 'prijato' || (planned && !hasDate), 'termin', 'Zadat termín');
  add(planned && hasDate, 'realizace', 'Potvrdit realizaci');
  add(job.stage === 'hotovo', 'podekovat', 'Poděkovat a požádat o hodnocení');
  add(preparing && job.quote_id === null, 'nabidka_nova', 'Vytvořit nabídku');
  add(preparing && job.quote_id !== null, 'nabidka', 'Otevřít nabídku');
  add(active && !planned && job.stage !== 'prijato', 'termin', 'Klient přijal, naplánovat');
  add(planned && hasDate, 'termin', 'Změnit termín');
  add((active && !planned) || (planned && !hasDate), 'realizace', 'Už je hotovo');
  add(!waiting, 'email', 'Napsat e-mail');
  add(active && !!job.next_step && job.next_step !== 'Realizace', 'splneno', 'Připomínka splněná');
  add(waiting, 'vyrizeno', 'Vyřízeno, odpověď není potřeba');
  add(true, 'poznamka', 'Zapsat hovor nebo poznámku');
  // U naplánované zakázky je připomenutím samotný termín realizace (mění ho „Změnit termín“).
  add((active && !hasDate) || job.stage === 'hotovo' || job.stage === 'hodnoceni', 'odlozit', 'Připomenout v…');
  add(job.stage === 'hotovo' || job.stage === 'hodnoceni', 'hodnotil', 'Už hodnotil');
  add(job.stage === 'hotovo' || job.stage === 'hodnoceni', 'reklamace', 'Reklamace, neposílat prosbu');
  add(job.stage === 'hotovo', 'uzavrit', 'Uzavřít bez poděkování');
  add(job.stage === 'hodnoceni' || job.stage === 'dotaz', 'uzavrit', 'Uzavřít');
  add(job.customer_id !== null && job.customer_jobs > 1, 'sloucit', 'Sloučit s jinou zakázkou…');
  add(job.stage === 'odmitnuto', 'otevrit', 'Znovu otevřít');
  add(active, 'ztraceno', 'Ztraceno…', true);
  return out;
}
