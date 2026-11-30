import { authReady, json, origin, redis, session, storageReady } from '../lib/server.js';
import { league, isOpen, validTeam, points, placementPoints } from '../lib/league.js';

export default async function handler(req, res) {
  const user = session(req);
  const key = 'fanta:teams:' + league.event.id;
  const open = isOpen();
  const admins = (process.env.DISCORD_ADMIN_IDS ?? '').split(',').map(id => id.trim()).filter(Boolean);
  const admin = Boolean(user && (admins.length ? admins.includes(user.id) :
    ['tigerdeath', 'giobbe'].includes(user.username?.toLowerCase())));
  const resultsKey = 'fanta:placements:' + league.event.id;
  const asMap = value => Array.isArray(value) ?
    Object.fromEntries(Array.from({length:value.length / 2}, (_, i) => value.slice(i * 2, i * 2 + 2))) : (value ?? {});
  try {
    if (req.method === 'GET') {
      const storage = storageReady();
      const [all, results] = storage ? await Promise.all([redis('HGETALL', key), redis('HGETALL', resultsKey)]) : [];
      const teams = Object.values(asMap(all)).map(value => JSON.parse(value)).filter(validTeam);
      const placements = asMap(results);
      const scores = {...league.scores};
      for (const [id, placement] of Object.entries(placements)) {
        if (Object.hasOwn(placementPoints, placement)) scores[id] = placementPoints[placement];
      }
      const ranking = teams.map(team => ({
        name:team.name, players:team.players, captain:team.captain, points:points(team, scores)
      })).sort((a,b) => b.points - a.points || a.name.localeCompare(b.name, 'it'));
      const own = teams.find(team => team.owner === user?.id);
      return json(res, 200, {user:user ? {name:user.name} : null, team:own ? {players:own.players,captain:own.captain} : null,
        ranking, open, storage, auth:authReady(), admin, placements, scores, placementPoints});
    }
    if (req.method !== 'POST') return json(res, 405, {});
    if (!user) return json(res, 401, {error:'Accedi con Discord.'});
    if (req.headers.origin !== origin()) return json(res, 403, {error:'Richiesta non autorizzata.'});
    if (req.body?.action === 'placement') {
      if (!admin) return json(res, 403, {error:'Solo gli amministratori possono assegnare i piazzamenti.'});
      const {id, placement} = req.body;
      if (!Number.isInteger(id) || id < 1 || id > league.players.length ||
          typeof placement !== 'string' || (placement !== '' && !Object.hasOwn(placementPoints, placement))) {
        return json(res, 400, {error:'Giocatore o piazzamento non valido.'});
      }
      if (!storageReady()) return json(res, 503, {error:'Archivio non configurato.'});
      if (placement) await redis('HSET', resultsKey, id, placement);
      else await redis('HDEL', resultsKey, id);
      return json(res, 200, {saved:true});
    }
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
