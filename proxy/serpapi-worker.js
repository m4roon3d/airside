// Optional: a tiny Cloudflare Worker that lets airside call SerpApi from the browser.
// SerpApi doesn't send CORS headers, so browsers block direct calls.
// Deploy with `npx wrangler deploy proxy/serpapi-worker.js --name airside-proxy`,
// then paste https://airside-proxy.<you>.workers.dev/?url={url} into airside Settings → Proxy URL.
const ALLOWED_ORIGINS = ['https://m4roon3d.github.io', 'http://localhost:5173', 'http://localhost:4173'];

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    const target = new URL(request.url).searchParams.get('url') || '';
    // Only forward to SerpApi, so the worker can't be used as an open proxy.
    if (!target.startsWith('https://serpapi.com/search')) return new Response('Only SerpApi search URLs are allowed', { status: 400, headers: cors });
    const res = await fetch(target, { headers: { Accept: 'application/json' } });
    return new Response(res.body, { status: res.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  },
};
