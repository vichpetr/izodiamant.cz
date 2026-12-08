import { redirect } from 'next/navigation';

export default async function PrehledRedirect({ searchParams }: { searchParams: Promise<{ od?: string; do?: string }> }) {
  const { od, do: to } = await searchParams;
  const query = new URLSearchParams();
  if (od) query.set('od', od);
  if (to) query.set('do', to);
  redirect(`/sprava/statistiky${query.size ? `?${query}` : ''}`);
}
