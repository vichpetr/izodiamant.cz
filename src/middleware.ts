import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { LLMS_MD } from '@/lib/llms';
import { allowRequest } from '@/lib/rateLimit';
import { contentSecurityPolicy } from '@/lib/csp';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Pojistka proti zahlcení jedním klientem (viz src/lib/rateLimit.ts). Statické soubory se
  // nepočítají; bez bindingu RATE_LIMITER (dev, testy) požadavek vždy projde.
  if (!pathname.includes('.') && !(await allowRequest(request.headers.get('cf-connecting-ip')))) {
    return new NextResponse('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' },
    });
  }
  const acceptHeader = request.headers.get('accept') || '';

  // 0. Skrytá admin sekce /sprava: rychlý UX redirect nepřihlášených na login.
  //    (Skutečná bezpečnostní hranice je auth() v server komponentách/actions –
  //    tady jen kontrolujeme přítomnost session cookie, ať se nepřihlášený uživatel
  //    hned vrátí na přihlášení.) Musí být PŘED markdown negociací, aby ji
  //    Accept: text/markdown nemohl obejít.
  if (pathname === '/sprava' || pathname.startsWith('/sprava/')) {
    const hasSession =
      request.cookies.has('authjs.session-token') ||
      request.cookies.has('__Secure-authjs.session-token');
    if (pathname !== '/sprava/prihlaseni' && !hasSession) {
      return NextResponse.redirect(new URL('/sprava/prihlaseni', request.url));
    }
    return privatePageResponse(request);
  }

  if (pathname === '/hodnoceni' || pathname.startsWith('/hodnoceni/') || pathname.startsWith('/odhlasit/')) {
    const response = privatePageResponse(request);
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  }

  // 1. Handle Markdown Negotiation for ANY page if requested
  // This is a common requirement for agent-readiness scanners.
  // Skip real static files (auth.md, llms.txt, robots.txt, …) – those must be
  // served as-is, jinak by /auth.md vracelo obsah llms.txt a přišlo o svůj heading.
  const isStaticFile = pathname.includes('.');
  if (acceptHeader.includes('text/markdown') && !isStaticFile) {
    const response = new NextResponse(LLMS_MD);
    
    // Explicitly set headers for Markdown for Agents
    response.headers.set('Content-Type', 'text/markdown; charset=utf-8');
    response.headers.set('Vary', 'Accept');
    // Hrubý odhad (~4 znaky na token) – jinak by hodnota zastarala s každou úpravou llms.txt.
    response.headers.set('X-Markdown-Tokens', String(Math.ceil(LLMS_MD.length / 4)));
    
    // Discovery Link headers
    response.headers.set('Link', '</llms.txt>; rel="service-doc", </.well-known/api-catalog>; rel="api-catalog", </.well-known/openid-configuration>; rel="openid-configuration", </.well-known/oauth-protected-resource>; rel="oauth-protected-resource", </.well-known/agent-card.json>; rel="agent-card", </.well-known/ai-catalog.json>; rel="ai-catalog"');
    
    return response;
  }

  // 2. Handle discovery headers for regular HTML requests on the homepage
  if (pathname === '/') {
    const response = NextResponse.next();
    response.headers.set('Link', '</llms.txt>; rel="service-doc", </.well-known/api-catalog>; rel="api-catalog", </.well-known/openid-configuration>; rel="openid-configuration", </.well-known/oauth-protected-resource>; rel="oauth-protected-resource", </.well-known/agent-card.json>; rel="agent-card", </.well-known/ai-catalog.json>; rel="ai-catalog"');
    response.headers.set('Vary', 'Accept'); // Important for negotiation caching
    return response;
  }

  return NextResponse.next();
}

export const config = {
  // Match content pages but explicitly exclude static assets and .well-known
  matcher: [
    '/((?!api|_next/static|_next/image|.well-known|favicon.ico).*)',
  ],
};

function privatePageResponse(request: NextRequest) {
  if (process.env.CSP_NONCES === 'true') {
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    const policy = contentSecurityPolicy(`'nonce-${nonce}'`);
    const headers = new Headers(request.headers);
    headers.set('x-nonce', nonce);
    headers.set('Content-Security-Policy', policy);
    const response = NextResponse.next({ request: { headers } });
    response.headers.set(process.env.CSP_ENFORCE === 'true'
      ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only', policy);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
  return NextResponse.next();
}
