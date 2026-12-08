import { headers } from 'next/headers';
import { PRODUCTION_ORIGIN } from '@/lib/quotes/reviewLink';

const PREVIEW_HOST = /^[a-z0-9-]+-izodiamant\.petr-c3c\.workers\.dev$/;
const LOCAL_HOST = /^localhost(:\d+)?$/;

/** Odkazy v e-mailu klientovi smí vést jen na produkci nebo vlastní preview, nikdy na host z hlavičky. */
export async function siteOrigin(): Promise<string> {
  const host = (await headers()).get('host')?.toLowerCase() ?? '';
  if (PREVIEW_HOST.test(host)) return `https://${host}`;
  if (LOCAL_HOST.test(host)) return `http://${host}`;
  return PRODUCTION_ORIGIN;
}
