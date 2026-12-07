import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireAdmin } from './zakazky/auth';

export const metadata: Metadata = { title: 'Správa zakázek', robots: { index: false, follow: false } };

export default async function SpravaPage() {
  await requireAdmin(true);
  redirect('/sprava/zakazky');
}
