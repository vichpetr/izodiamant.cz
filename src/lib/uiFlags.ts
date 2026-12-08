// Přepínače vzhledu správy pro každého přihlášeného uživatele zvlášť. Hodnoty jsou v tabulce
// settings pod klíčem `ui-flags:<e-mail>`, takže nepotřebují změnu schématu a platí na všech
// zařízeních daného uživatele. Neznámé nebo chybějící přepínače jsou vypnuté.

export interface UiFlagDef {
  label: string;
  description: string;
}

export const UI_FLAGS = {
  novaSprava: {
    label: 'Nová správa zakázek',
    description: 'Denní práce na záložce Zakázky, ceník a statistiky na vlastních záložkách. Vypnuto = původní rozložení s Nabídkami.',
  },
} satisfies Record<string, UiFlagDef>;

export type UiFlag = keyof typeof UI_FLAGS & string;
export type UiFlags = Record<string, boolean>;

interface SettingsDb {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      run(): Promise<unknown>;
    };
  };
}

const KNOWN = (): string[] => Object.keys(UI_FLAGS);

export function uiFlagsKey(email: string): string {
  return `ui-flags:${email.trim().toLowerCase()}`;
}

export function isUiFlag(name: unknown, known: string[] = KNOWN()): name is UiFlag {
  return typeof name === 'string' && known.includes(name);
}

export function parseUiFlags(value: string | null | undefined, known: string[] = KNOWN()): UiFlags {
  const flags: UiFlags = Object.fromEntries(known.map((name) => [name, false]));
  if (!value) return flags;
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === 'object') {
      for (const name of known) flags[name] = (parsed as Record<string, unknown>)[name] === true;
    }
  } catch {
    // Poškozená hodnota = všechno vypnuté, správa se načte v původním vzhledu.
  }
  return flags;
}

export async function getUiFlags(db: SettingsDb | null, email: string | null | undefined, known: string[] = KNOWN()): Promise<UiFlags> {
  if (!db || !email || known.length === 0) return parseUiFlags(null, known);
  const row = await db
    .prepare('SELECT value FROM settings WHERE key = ?')
    .bind(uiFlagsKey(email))
    .first<{ value: string }>()
    .catch(() => null);
  return parseUiFlags(row?.value, known);
}

export async function setUiFlag(
  db: SettingsDb,
  email: string,
  flag: string,
  on: boolean,
  now: string,
  known: string[] = KNOWN(),
): Promise<UiFlags> {
  if (!isUiFlag(flag, known)) throw new Error('Neznámý přepínač vzhledu.');
  const flags = { ...(await getUiFlags(db, email, known)), [flag]: on };
  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    )
    .bind(uiFlagsKey(email), JSON.stringify(flags), now, email)
    .run();
  return flags;
}
