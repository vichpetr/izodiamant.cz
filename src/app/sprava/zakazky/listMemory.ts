// Odkud se do detailu přišlo: filtr, pořadí zakázek a pozice v seznamu (jen v této záložce prohlížeče).

const KEY = 'sprava-zakazky';
export interface ListMemory { url: string; ids: number[]; y: number; back?: boolean }

export function rememberList(memory: ListMemory) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(memory));
  } catch {}
}

export function recallList(): ListMemory | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ListMemory) : null;
  } catch {
    return null;
  }
}
