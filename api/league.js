import { authReady, json, origin, redis, session, storageReady } from '../lib/server.js';
import { league, isOpen, validTeam, points } from '../lib/league.js';

export default async function handler(req, res) {
  const user = session(req);
  const key = 'fanta:teams:' + league.event.id;
  const open = isOpen();
  try {
    if (req.method === 'GET') {
      const storage = storageReady();
      const raw = storage && open && user ? await redis('HGET', key, user.id) : null;
      const all = storage && !open ? await redis('HGETALL', key) : null;
      const entries = Array.isArray(all) ? all.filter((_, index) => index % 2 === 1) : Object.values(all ?? {});
      const teams = entries.map(value => JSON.parse(value)).filter(validTeam);
      const played = Object.keys(league.scores).length > 0;
      const ranking = played ? teams.map(team => ({name:team.name, points:points(team)}))
        .sort((a,b) => b.points - a.points || a.name.localeCompare(b.name, 'it')) : [];
      const own = open ? (raw ? JSON.parse(raw) : null) : teams.find(team => team.owner === user?.id);
      return json(res, 200, {user:user ? {name:user.name} : null, team:own ? {players:own.players,captain:own.captain} : null,
        ranking, open, storage, auth:authReady()});
    }
    if (req.method !== 'POST') return json(res, 405, {});
    if (!user) return json(res, 401, {error:'Accedi con Discord per salvare.'});
    if (req.headers.origin !== origin()) return json(res, 403, {error:'Richiesta non autorizzata.'});
    const team = req.body;
    if (!validTeam(team)) return json(res, 400, {error:'Scegli tre giocatori diversi e un capitano.'});
    if (!isOpen()) return json(res, 409, {error:'Le iscrizioni sono chiuse.'});
    if (!storageReady()) return json(res, 503, {error:'Archivio delle squadre non configurato.'});
    await redis('HSET', key, user.id, JSON.stringify({owner:user.id,name:user.name,players:team.players,captain:team.captain}));
    return json(res, 200, {saved:true});
  } catch {
    return json(res, 503, {error:'Archivio momentaneamente non disponibile. Riprova.'});
  }
}
