import { redirect } from 'next/navigation';
import { isAllowed, safeAuth } from '@/auth';

export async function requireAdmin(redirectToLogin = false): Promise<string> {
  const session = await safeAuth();
  const email = session?.user?.email;
  if (!email || !isAllowed(email)) {
    if (redirectToLogin) redirect('/sprava/prihlaseni');
    throw new Error('Nemáte oprávnění.');
  }
  return email;
}
