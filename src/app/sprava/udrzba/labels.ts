import type { BackfillCounts } from '@/lib/quotes/backfill';

export const LABELS: Record<keyof Omit<BackfillCounts, 'hotovo'>, string> = {
  kontaktyNormalizace: 'Kontakty k normalizaci e-mailu a telefonu',
  zakazkyKNabidkam: 'Nabídky bez zakázky',
  zakazkyBezNabidky: 'Kontakty bez nabídky i zakázky',
  realizovaneZakazky: 'Realizace k označení na zakázce',
  prijateEmaily: 'Přijaté e-maily k přenesení',
  zpravyKNabidkam: 'Zprávy k nabídkám (kontrolují se všechny)',
  podekovani: 'Poděkování po realizaci (kontrolují se všechna)',
  podkladyKZakazce: 'Podklady bez zakázky',
  aktivitaZakazek: 'Zakázky s poslední aktivitou k opravě',
};
