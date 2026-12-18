// One-click odhlášení z hlavičky List-Unsubscribe (RFC 8058): poštovní klient pošle POST
// s tělem „List-Unsubscribe=One-Click“ a čeká jen na 2xx. GET (ruční otevření) vede na
// stránku s tlačítkem, aby odkaz neodhlásil už samotné otevření (skenery odkazů).

import { NextResponse } from 'next/server';
import { getDB } from '@/lib/db';
import { optOut, verifyOptOutToken } from '@/lib/quotes/optout';

type Ctx = { params: Promise<{ token: string }> };

export async function POST(_request: Request, { params }: Ctx) {
  const { token } = await params;
  const email = await verifyOptOutToken(token, process.env.AUTH_SECRET);
  const db = getDB();
  if (!email) return new NextResponse('Neplatný odkaz.', { status: 404 });
  if (!db) return new NextResponse('Služba není dostupná.', { status: 503 });
  await optOut(db, email, 'hlavicka');
  return new NextResponse('Odhlášeno.', { status: 200, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request, { params }: Ctx) {
  const { token } = await params;
  return NextResponse.redirect(new URL(`/odhlasit/${encodeURIComponent(token)}`, request.url), 303);
}
