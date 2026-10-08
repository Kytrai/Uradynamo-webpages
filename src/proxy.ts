import { NextResponse } from 'next/server';

// D1 authorization lives in the admin layout and in every Worker API handler.
// Middleware only prevents caching/indexing, without external auth refresh.
export function proxy() {
  const response = NextResponse.next();
  response.headers.set('X-Robots-Tag','noindex, nofollow');
  response.headers.set('Cache-Control','no-store');
  return response;
}
export const config = {matcher:['/admin/:path*','/api/admin/:path*']};
