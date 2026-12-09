import type { Metadata } from 'next';
import { requireAdmin } from './zakazky/auth';
import SpravaLanding from './SpravaLanding';

export const metadata: Metadata = { title: 'Správa zakázek', robots: { index: false, follow: false } };

export default async function SpravaPage() {
  await requireAdmin(true);
  return <SpravaLanding />;
}
