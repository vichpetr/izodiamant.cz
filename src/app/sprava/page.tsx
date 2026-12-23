import { redirect } from 'next/navigation';
import { requireAdmin } from './zakazky/auth';

/** Správa začíná přehledem práce na dnešek. */
export default async function SpravaPage() {
  await requireAdmin(true);
  redirect('/sprava/dnes');
}
