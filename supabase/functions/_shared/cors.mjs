// Browser transport policy is separate from authentication/authorization.
// Native/server callers have no Origin; every business handler still checks Auth.
const HEADERS = ['authorization', 'apikey', 'content-type', 'x-client-info', 'x-supabase-api-version'];
/** @param {Request} request
 * @param {string} origins
 * @param {(request: Request) => Response | Promise<Response>} handler */
export async function handleCors(request, origins, handler) {
 const origin = request.headers.get('origin');
 const allowed = origins.split(',').map(value => value.trim()).filter(Boolean);
 const headers = { Vary: 'Origin', 'Cache-Control': 'no-store' };
 if (origin && !allowed.includes(origin)) return Response.json({ message: 'Origin is not permitted' }, { status: 403, headers });
 if (origin) headers['Access-Control-Allow-Origin'] = origin;
 if (request.method === 'OPTIONS') {
  const requested = (request.headers.get('access-control-request-headers') ?? '').toLowerCase().split(',').map(value => value.trim()).filter(Boolean);
  if (!origin || request.headers.get('access-control-request-method') !== 'POST' || requested.some(value => !HEADERS.includes(value))) {
   return Response.json({ message: 'Preflight is not permitted' }, { status: 403, headers });
  }
  return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'POST, OPTIONS',
   'Access-Control-Allow-Headers': HEADERS.join(', '), 'Access-Control-Max-Age': '600' } });
 }
 let response;
 try { response = await handler(request); }
 catch { response = Response.json({ message: 'Service unavailable. No outcome was confirmed.' }, { status: 503 }); }
 const combined = new Headers(response.headers);
 for (const [name, value] of Object.entries(headers)) combined.set(name, value);
 return new Response(response.body, { status: response.status, headers: combined });
}
