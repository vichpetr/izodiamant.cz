import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { uiFlag } from './uiFlag';
import { requireAdmin } from './zakazky/auth';

export const metadata: Metadata = { title: 'Správa zakázek', robots: { index: false, follow: false } };

export default async function SpravaPage() {
  const email = await requireAdmin(true);
  redirect((await uiFlag(email, 'novaSprava')) ? '/sprava/zakazky' : '/sprava/zakaznici');
}
