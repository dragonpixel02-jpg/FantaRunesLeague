import { randomUUID } from 'node:crypto';
import { authReady, json, origin, redis, session, storageReady } from '../lib/server.js';
import { league, isOpen, validTeam, points, placementPoints } from '../lib/league.js';

const teamsKey = 'fanta:teams:' + league.event.id;
const legacyResultsKey = 'fanta:placements:' + league.event.id;
const eventsKey = 'fanta:events:' + league.event.id;
const resultsKey = 'fanta:event-placements:' + league.event.id;
const bonusKey = 'fanta:bonuses:{' + league.event.id + '}';
const bonusPlayersKey = bonusKey + ':players';
const rosterKey = 'fanta:roster:{' + league.event.id + '}';

function asMap(value) {
  if (!Array.isArray(value)) return value ?? {};
  const entries = [];
  for (let index = 0; index < value.length; index += 2) {
    entries.push([value[index], value[index + 1]]);
  }
  return Object.fromEntries(entries);
}

async function roster() {
  const extra = await redis('LRANGE', rosterKey, 0, -1);
  return [...league.players, ...(extra ?? []).map(value => JSON.parse(value))];
}

function canManage(user) {
  const admins = (process.env.DISCORD_ADMIN_IDS ?? '').split(',').map(id => id.trim()).filter(Boolean);
  return Boolean(user && (admins.length ? admins.includes(user.id) :
    ['tigerdeath', 'giobbe'].includes(user.username?.toLowerCase())));
}

function clean(value, maxLength) {
  return typeof value === 'string' && value.trim().length <= maxLength ? value.trim() : '';
}

async function manage(req, res) {
  const {action} = req.body;
  if (action === 'createEvent' || action === 'editEvent') {
    const name = clean(req.body.name, 80);
    const value = req.body.points;
    if (!name || !Number.isInteger(value) || value < 0 || value > 10000) {
      return json(res, 400, {error:'Inserisci un nome e un punteggio intero da 0 a 10.000.'});
    }
    const record = JSON.stringify({name,points:value});
    if (action === 'createEvent') {
      const id = randomUUID();
      await redis('HSET', bonusKey, id, record);
      return json(res, 201, {saved:true,id});
    }
    const id = req.body.eventId;
    if (typeof id !== 'string') return json(res, 400, {error:'Evento non valido.'});
    const updated = await redis('EVAL', `
      if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 0 then return 0 end
      redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
      return 1
    `, 1, bonusKey, id, record);
    return updated ? json(res, 200, {saved:true}) : json(res, 404, {error:'Evento non trovato.'});
  }
  if (action === 'removeEvent' || action === 'assignEvent') {
    const {eventId, id, assigned} = req.body;
    if (typeof eventId !== 'string') return json(res, 400, {error:'Evento non valido.'});
    if (action === 'removeEvent') {
      await redis('EVAL', `
        redis.call('DEL', KEYS[2])
        return redis.call('HDEL', KEYS[1], ARGV[1])
      `, 2, bonusKey, bonusPlayersKey + ':' + eventId, eventId);
      return json(res, 200, {saved:true});
    }
    const players = await roster();
    if (!Number.isInteger(id) || id < 1 || id > players.length || typeof assigned !== 'boolean') {
      return json(res, 400, {error:'Giocatore o assegnazione non valida.'});
    }
    const changed = await redis('EVAL', `
      if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 0 then return 0 end
      if ARGV[3] == '1' then redis.call('SADD', KEYS[2], ARGV[2])
      else redis.call('SREM', KEYS[2], ARGV[2]) end
      return 1
    `, 2, bonusKey, bonusPlayersKey + ':' + eventId, eventId, id, assigned ? 1 : 0);
    return changed ? json(res, 200, {saved:true}) : json(res, 404, {error:'Evento non trovato.'});
  }
  if (action === 'addPlayer') {
    const name = clean(req.body.name, 80);
    const nickname = clean(req.body.nickname, 60);
    if (!name || (req.body.nickname && !nickname)) return json(res, 400, {error:'Controlla nome e nickname.'});
    const baseNames = league.players.map(([label]) => label.normalize('NFKC').toLowerCase());
    const normalized = name.normalize('NFKC').toLowerCase();
    if (baseNames.includes(normalized)) return json(res, 409, {error:'Il giocatore è già nella rosa.'});
    const addUnique = `
      local added = redis.call('SADD', KEYS[2], ARGV[1])
      if added == 0 then return 0 end
      return redis.call('RPUSH', KEYS[1], ARGV[2])
    `;
    const added = await redis('EVAL', addUnique, 2, rosterKey, rosterKey + ':names', normalized, JSON.stringify([name,nickname]));
    if (!added) return json(res, 409, {error:'Il giocatore è già nella rosa.'});
    return json(res, 201, {saved:true});
  }
  if (action !== 'placement') return json(res, 400, {error:'Operazione sconosciuta.'});
  const {id, placement, eventId = league.event.id} = req.body;
  const players = await roster();
  if (!Number.isInteger(id) || id < 1 || id > players.length ||
      typeof placement !== 'string' || (placement !== '' && !Object.hasOwn(placementPoints, placement))) {
    return json(res, 400, {error:'Giocatore o piazzamento non valido.'});
  }
  const original = eventId === league.event.id;
  if (!original && (typeof eventId !== 'string' || !await redis('HEXISTS', eventsKey, eventId))) {
    return json(res, 400, {error:'Evento non valido.'});
  }
  const key = original ? legacyResultsKey : resultsKey;
  const field = original ? id : eventId + ':' + id;
  if (placement) await redis('HSET', key, field, placement);
  else await redis('HDEL', key, field);
  return json(res, 200, {saved:true});
}

export default async function handler(req, res) {
  const user = session(req);
  const admin = canManage(user);
  const storage = storageReady();
  try {
    if (req.method === 'GET') {
      const [players = league.players, all, original, extraEvents, results, bonusRecords] = storage ? await Promise.all([
        roster(), redis('HGETALL', teamsKey), redis('HGETALL', legacyResultsKey),
        redis('HGETALL', eventsKey), redis('HGETALL', resultsKey), redis('HGETALL', bonusKey)
      ]) : [];
      const events = [{id:league.event.id,name:league.event.name},
        ...Object.entries(asMap(extraEvents)).map(([id,name]) => ({id,name}))];
      const byEvent = Object.fromEntries(events.map(({id}) => [id, {}]));
      byEvent[league.event.id] = asMap(original);
      for (const [field, placement] of Object.entries(asMap(results))) {
        const [eventId, id] = field.split(':');
        if (Object.hasOwn(byEvent, eventId)) byEvent[eventId][id] = placement;
      }
      const scores = {...league.scores};
      for (const [eventId, placements] of Object.entries(byEvent)) {
        for (const [id, placement] of Object.entries(placements)) {
          if (!Object.hasOwn(placementPoints, placement)) continue;
          if (eventId === league.event.id) scores[id] = placementPoints[placement];
          else scores[id] = (scores[id] ?? 0) + placementPoints[placement];
        }
      }
      const bonuses = await Promise.all(Object.entries(asMap(bonusRecords)).map(async ([id,record]) => ({
        id, ...JSON.parse(record), players:(await redis('SMEMBERS', bonusPlayersKey + ':' + id) ?? []).map(Number)
      })));
      for (const bonus of bonuses) {
        for (const id of bonus.players) scores[id] = (scores[id] ?? 0) + bonus.points;
      }
      const teams = Object.values(asMap(all)).map(value => JSON.parse(value))
        .filter(team => validTeam(team, players.length));
      const ranking = teams.map(team => ({
        name:team.name, players:team.players, captain:team.captain, points:points(team, scores)
      })).sort((a,b) => b.points - a.points || a.name.localeCompare(b.name, 'it'));
      const own = teams.find(team => team.owner === user?.id);
      return json(res, 200, {user:user ? {name:user.name} : null, team:own ? {players:own.players,captain:own.captain} : null,
        ranking, open:isOpen(), storage, auth:authReady(), admin, events, bonuses, players, byEvent, scores, placementPoints});
    }
    if (req.method !== 'POST') return json(res, 405, {});
    if (!user) return json(res, 401, {error:'Accedi con Discord.'});
    if (req.headers.origin !== origin()) return json(res, 403, {error:'Richiesta non autorizzata.'});
    if (req.body?.action && !admin) return json(res, 403, {error:'Operazione riservata agli amministratori.'});
    if (!storage) return json(res, 503, {error:'Archivio non configurato.'});
    if (req.body?.action) return await manage(req, res);
    const players = await roster();
    const team = req.body;
    if (!validTeam(team, players.length)) return json(res, 400, {error:'Scegli tre giocatori diversi e un capitano.'});
    if (!isOpen()) return json(res, 409, {error:'Le iscrizioni sono chiuse.'});
    await redis('HSET', teamsKey, user.id, JSON.stringify({owner:user.id,name:user.name,players:team.players,captain:team.captain}));
    return json(res, 200, {saved:true});
  } catch {
    return json(res, 503, {error:'Archivio momentaneamente non disponibile. Riprova.'});
  }
}
