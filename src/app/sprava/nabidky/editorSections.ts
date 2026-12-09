export type EditorSection = 'client' | 'wall' | 'technology' | 'transport' | 'texts';

export function sectionForError(message: string): EditorSection | null {
  if (/polož|technolog|variant|řezn.*ploch/i.test(message)) return 'technology';
  if (/vzdálenost|doprav/i.test(message)) return 'transport';
  if (/zdiv|délka řezu|materiál/i.test(message)) return 'wall';
  if (/klient|e-mail|obec|adres|kontakt|místo realizace/i.test(message)) return 'client';
  if (/úvod|podmínk|poznámk/i.test(message)) return 'texts';
  return null;
}
