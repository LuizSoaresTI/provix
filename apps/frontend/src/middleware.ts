import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const token = request.cookies.get('provix_token')?.value;
  const { pathname } = request.nextUrl;

  if (/^\/[^/]+\/central(\/|$)/.test(pathname)) {
    return NextResponse.next();
  }

  if (pathname.startsWith('/e/')) {
    if (!token) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  const publicPaths = ['/login'];
  if (publicPaths.includes(pathname)) return NextResponse.next();

  if (!token) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api).*)'],
};
