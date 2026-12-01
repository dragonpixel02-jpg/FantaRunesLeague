import { randomBytes } from 'node:crypto';
import { authReady, cookie, origin, redirect, setCookie, signSession, json, redis, storageReady } from '../lib/server.js';

import { avatarsKey } from '../lib/discord-avatar.js';

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const action = url.searchParams.get('action') ?? 'login';
  if (!authReady()) return redirect(res, '/?accesso=configurazione');
  if (action === 'logout') {
    if (req.method !== 'POST' || req.headers.origin !== origin()) return json(res, 403, {});
    return redirect(res, '/', [setCookie('fr_session', '', 0)]);
  }
  if (req.method !== 'GET') return json(res, 405, {});
  const redirectUri = origin() + '/api/auth?action=callback';
  const client_id = process.env.DISCORD_CLIENT_ID;
  if (action === 'login') {
    const state = randomBytes(32).toString('base64url');
    const params = new URLSearchParams({client_id, redirect_uri:redirectUri, response_type:'code', scope:'identify', state});
    return redirect(res, 'https://discord.com/oauth2/authorize?' + params, [setCookie('fr_state', state, 600)]);
  }
  if (action !== 'callback') return json(res, 404, {});
  const clearState = setCookie('fr_state', '', 0);
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  if (!code || !state || state !== cookie(req, 'fr_state')) return redirect(res, '/?accesso=errore', [clearState]);
  try {
    const tokenResponse = await fetch('https://discord.com/api/v10/oauth2/token', {
      method:'POST',
      body:new URLSearchParams({client_id, client_secret:process.env.DISCORD_CLIENT_SECRET,
        grant_type:'authorization_code', code, redirect_uri:redirectUri}),
      signal:AbortSignal.timeout(8000)
    });
    if (!tokenResponse.ok) throw new Error('Discord token');
    const token = await tokenResponse.json();
    const profileResponse = await fetch('https://discord.com/api/v10/users/@me', {
      headers:{Authorization:'Bearer ' + token.access_token},
      signal:AbortSignal.timeout(8000)
    });
    if (!profileResponse.ok) throw new Error('Discord profile');
    const profile = await profileResponse.json();
    if (!/^\d{17,20}$/.test(profile.id) || !profile.username) throw new Error('Discord identity');
    const user = {id:profile.id, name:profile.global_name || profile.username, username:profile.username, avatar:profile.avatar ?? null};
    if (storageReady()) {
      try {
        if (user.avatar) await redis('HSET', avatarsKey, user.id, user.avatar);
        else await redis('HDEL', avatarsKey, user.id);
      } catch {
        // The signed session still carries the avatar if Redis is temporarily unavailable.
      }
    }
    return redirect(res, '/#squadra', [clearState, setCookie('fr_session', signSession(user), 604800)]);
  } catch {
    return redirect(res, '/?accesso=errore', [clearState]);
  }
}
