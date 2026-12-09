import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { uiFlag } from './uiFlag';
import { requireAdmin } from './zakazky/auth';
import SpravaLanding from './SpravaLanding';

export const metadata: Metadata = { title: 'Správa zakázek', robots: { index: false, follow: false } };

export default async function SpravaPage() {
  const email = await requireAdmin(true);
  if (!(await uiFlag(email, 'novaSprava'))) redirect('/sprava/zakaznici');
  return <SpravaLanding />;
}
