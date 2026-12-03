import { cookies } from 'next/headers';
export async function POST(request: Request) {
  (await cookies()).delete('mirova_session');
  return Response.redirect(new URL('/login', request.url), 303);
}
