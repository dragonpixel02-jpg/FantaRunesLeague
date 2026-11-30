import { createHmac, timingSafeEqual } from 'node:crypto';

export const origin = () => new URL(process.env.APP_URL).origin;
export const authReady = () => Boolean(process.env.APP_URL && process.env.DISCORD_CLIENT_ID &&
  process.env.DISCORD_CLIENT_SECRET && (process.env.SESSION_SECRET?.length ?? 0) >= 32);

export function cookie(req, name) {
  return (req.headers.cookie ?? '').split(';').map(part => part.trim())
    .find(part => part.startsWith(name + '='))?.slice(name.length + 1);
}

export function setCookie(name, value, age) {
  const secure = origin().startsWith('https:') ? '; Secure' : '';
  return name + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + secure;
}

function signature(payload) {
  return createHmac('sha256', process.env.SESSION_SECRET).update(payload).digest('base64url');
}

export function signSession(user) {
  const payload = Buffer.from(JSON.stringify({user, expires: Date.now() + 604800000})).toString('base64url');
  return payload + '.' + signature(payload);
}

export function session(req) {
  if (!authReady()) return null;
  const [payload, sig, extra] = (cookie(req, 'fr_session') ?? '').split('.');
  if (!payload || !sig || extra !== undefined) return null;
  const expected = Buffer.from(signature(payload));
  const supplied = Buffer.from(sig);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  try {
    const {user, expires} = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return expires > Date.now() ? user : null;
  } catch {
    return null;
  }
}

export function redirect(res, location, cookies = []) {
  res.setHeader('Cache-Control', 'no-store');
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.writeHead(303, {Location:location});
  res.end();
}

export function json(res, status, value) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(value);
}

function storageCredentials() {
  const { UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN,
    STORAGE_KV_REST_API_URL, STORAGE_KV_REST_API_TOKEN } = process.env;
  if (UPSTASH_REDIS_REST_URL && UPSTASH_REDIS_REST_TOKEN) {
    return { url: UPSTASH_REDIS_REST_URL, token: UPSTASH_REDIS_REST_TOKEN };
  }
  if (STORAGE_KV_REST_API_URL && STORAGE_KV_REST_API_TOKEN) {
    return { url: STORAGE_KV_REST_API_URL, token: STORAGE_KV_REST_API_TOKEN };
  }
  return null;
}

export const storageReady = () => Boolean(storageCredentials());

export async function redis(...command) {
  const { url, token } = storageCredentials();
  const response = await fetch(url, {
    method:'POST',
    headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'},
    body:JSON.stringify(command),
    signal:AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error('Archivio non disponibile');
  const data = await response.json();
  if (data.error) throw new Error('Comando archivio fallito');
  return data.result;
}
