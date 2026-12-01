import { redis, storageReady } from '../lib/server.js';
import { photosKey, teamLogosKey } from '../lib/league.js';

export default async function handler(req, res) {
  const query = new URL(req.url, 'http://localhost').searchParams;
  const team = query.get('team');
  const id = team ?? query.get('id');
  const valid = team === null ? /^[1-9][0-9]{0,8}$/.test(id ?? '') : /^[a-f0-9-]{36}$/.test(team);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' || !valid || !storageReady()) {
    res.statusCode = req.method === 'GET' ? 404 : 405;
    return res.end();
  }
  try {
    const record = await redis('HGET', team === null ? photosKey : teamLogosKey, id);
    const [format, encoded] = (record ?? '').split(':');
    if (!['png', 'jpeg'].includes(format) || !encoded) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=300');
    res.setHeader('Content-Type', 'image/' + format);
    return res.end(Buffer.from(encoded, 'base64'));
  } catch {
    res.statusCode = 503;
    return res.end();
  }
}
