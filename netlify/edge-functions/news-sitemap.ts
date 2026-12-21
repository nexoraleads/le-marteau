import type { Config, Context } from '@netlify/edge-functions';
import { filterNewsWindow } from '../../scripts/news-window.mjs';

export default async function newsSitemap(request: Request, context: Context) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return;
  const staticResponse = await context.next({ sendConditionalRequest: false });
  if (!staticResponse.ok) return staticResponse;
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Content-Type': 'application/xml; charset=utf-8',
  });
  const robots = staticResponse.headers.get('X-Robots-Tag');
  if (robots) headers.set('X-Robots-Tag', robots);
  const body = request.method === 'HEAD' ? null : filterNewsWindow(await staticResponse.text());
  return new Response(body, { headers });
}

export const config: Config = { path: '/news-sitemap.xml' };
