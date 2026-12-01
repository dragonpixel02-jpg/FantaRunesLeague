import { redis, storageReady } from '../lib/server.js';
import { photosKey } from '../lib/league.js';

export default async function handler(req, res) {
  const id = new URL(req.url, 'http://localhost').searchParams.get('id');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' || !/^[1-9][0-9]{0,8}$/.test(id ?? '') || !storageReady()) {
    res.statusCode = req.method === 'GET' ? 404 : 405;
    return res.end();
  }
  try {
    const record = await redis('HGET', photosKey, id);
    const [format, encoded] = (record ?? '').split(':');
    if (!['png', 'jpeg'].includes(format) || !encoded) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader('Content-Type', 'image/' + format);
    return res.end(Buffer.from(encoded, 'base64'));
  } catch {
    res.statusCode = 503;
    return res.end();
  }
}
