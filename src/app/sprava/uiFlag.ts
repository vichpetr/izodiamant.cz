import { getDB } from '@/lib/db';
import { getUiFlags, type UiFlag } from '@/lib/uiFlags';

export async function uiFlag(email: string | null | undefined, flag: UiFlag): Promise<boolean> {
  return (await getUiFlags(getDB(), email))[flag] ?? false;
}
