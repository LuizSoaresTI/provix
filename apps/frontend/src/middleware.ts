import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const token = request.cookies.get('provix_token')?.value;
  const signedIn = request.cookies.get('provix_auth')?.value === '1';
  const hasSession = Boolean(token || signedIn);
  const { pathname } = request.nextUrl;

  if (/^\/[^/]+\/central(\/|$)/.test(pathname)) {
    return NextResponse.next();
  }

  if (/^\/[^/]+\/pre-cadastro(\/|$)/.test(pathname)) {
    return NextResponse.next();
  }

  if (/^\/[^/]+\/assinatura\/[a-f0-9]{64}(\/|$)/.test(pathname)) {
    return NextResponse.next();
  }

  if (pathname.startsWith('/e/')) {
    if (!hasSession) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  const publicPaths = ['/login', '/provix.svg', '/simbolo%20provix.svg', '/favicon.png'];
  if (publicPaths.includes(pathname)) return NextResponse.next();

  if (!hasSession) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api).*)'],
};
