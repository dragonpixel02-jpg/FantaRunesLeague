import { randomUUID } from 'node:crypto';
import { authReady, json, origin, redis, session, storageReady } from '../lib/server.js';
import { league, isOpen, validTeam, points, placementPoints, photosKey, teamLogosKey } from '../lib/league.js';

import { avatarsKey, discordAvatar } from '../lib/discord-avatar.js';

const teamsKey = 'fanta:teams:' + league.event.id;
const legacyResultsKey = 'fanta:placements:' + league.event.id;
const eventsKey = 'fanta:events:' + league.event.id;
const resultsKey = 'fanta:event-placements:' + league.event.id;
const topAssignmentsKey = 'fanta:top-assignments:' + league.event.id;
const rulesKey = 'fanta:scoring-rules:' + league.event.id;
const bonusKey = 'fanta:bonuses:{' + league.event.id + '}';
const bonusPlayersKey = bonusKey + ':players';
const playerTeamsKey = 'fanta:player-teams:' + league.event.id;
const profilesKey = 'fanta:player-profiles:' + league.event.id;
const removedPlayersKey = 'fanta:removed-players:' + league.event.id;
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

async function removedPlayers() {
  return new Set((await redis('SMEMBERS', removedPlayersKey) ?? []).map(Number));
}

function visibleFormation(team, removed) {
  return team ? {
    players:team.players.map(id => removed.has(id) ? null : id),
    captain:removed.has(team.captain) ? null : team.captain,
    teamName:team.teamName ?? ''
  } : null;
}

function canManage(user) {
  const admins = (process.env.DISCORD_ADMIN_IDS ?? '').split(',').map(id => id.trim()).filter(Boolean);
  return Boolean(user && (admins.length ? admins.includes(user.id) :
    ['tigerdeath', 'giobbe'].includes(user.username?.toLowerCase())));
}

function clean(value, maxLength) {
  return typeof value === 'string' && value.trim().length <= maxLength ? value.trim() : '';
}

function externalLink(raw) {
  if (!raw) return '';
  const url = URL.canParse(raw) && new URL(raw);
  return url && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
}

async function scoringRules() {
  const values = asMap(await redis('HGETALL', rulesKey));
  return Object.fromEntries(Object.entries(values).map(([id,value]) => [id, JSON.parse(value)]));
}

function legacyEvents(extra) {
  return [{id:league.event.id,name:league.event.name},
    ...Object.entries(asMap(extra)).map(([id,name]) => ({id,name}))];
}

async function manage(req, res) {
  const {action} = req.body;
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
  if (['setScoringRule','createEvent','editEvent'].includes(action) &&
      (description.length > 500 || (req.body.description !== undefined && typeof req.body.description !== 'string'))) {
    return json(res, 400, {error:'La descrizione può contenere al massimo 500 caratteri.'});
  }
  if (action === 'setScoringRule' || action === 'deleteScoringRule') {
    const {kind, id, enabled, points: value} = req.body;
    const name = clean(req.body.name, 80);
    if (typeof id !== 'string') {
      return json(res, 400, {error:'Regola non valida.'});
    }
    const top = kind === 'top' && Object.hasOwn(placementPoints, id);
    const event = kind === 'legacy' && (id === league.event.id || await redis('HEXISTS', eventsKey, id));
    if (!top && !event) return json(res, 404, {error:'Regola non trovata.'});
    const deletedKey = 'deleted:' + kind + ':' + id;
    if (action === 'deleteScoringRule') {
      await redis('HSET', rulesKey, deletedKey, 'true');
      return json(res, 200, {saved:true});
    }
    if (await redis('HEXISTS', rulesKey, deletedKey)) return json(res, 404, {error:'Evento eliminato.'});
    if (!name || typeof enabled !== 'boolean') return json(res, 400, {error:'Regola non valida.'});
    if (top && (!Number.isInteger(value) || value < -10000 || value > 10000)) {
      return json(res, 400, {error:'Inserisci un punteggio intero da -10.000 a 10.000.'});
    }
    const overrides = req.body.overrides ?? {};
    if (event && (typeof overrides !== 'object' || Array.isArray(overrides) ||
        Object.entries(overrides).some(([key,points]) => !Object.hasOwn(placementPoints,key) ||
          !Number.isInteger(points) || points < -10000 || points > 10000))) {
      return json(res, 400, {error:'Controlla i punti dei piazzamenti per questo evento.'});
    }
    await redis('HSET', rulesKey, kind + ':' + id,
      JSON.stringify(top ? {name,description,enabled,points:value} : {name,description,enabled,overrides}));
    return json(res, 200, {saved:true});
  }
  if (action === 'createEvent' || action === 'editEvent') {
    const name = clean(req.body.name, 80);
    const value = req.body.points;
    if (!name || !Number.isInteger(value) || value < -10000 || value > 10000) {
      return json(res, 400, {error:'Inserisci un nome e un punteggio intero da -10.000 a 10.000.'});
    }
    const record = JSON.stringify({name,description,points:value});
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
  if (action === 'assignTop') {
    const {eventId, id, assigned} = req.body;
    const players = await roster();
    const rules = await scoringRules();
    if (typeof eventId !== 'string' || !Object.hasOwn(placementPoints, eventId) ||
        rules['deleted:top:' + eventId] || rules['top:' + eventId]?.enabled === false ||
        !Number.isInteger(id) || id < 1 || id > players.length || typeof assigned !== 'boolean') {
      return json(res, 400, {error:'Evento, giocatore o assegnazione non valida.'});
    }
    await redis('HSET', topAssignmentsKey, eventId + ':' + id, assigned ? '1' : '0');
    return json(res, 200, {saved:true});
  }
  if (action === 'setPhoto' || action === 'setTeamLogo') {
    const {id, photo} = req.body;
    const teamLogo = action === 'setTeamLogo';
    const validId = teamLogo
      ? typeof id === 'string' && await redis('HEXISTS', playerTeamsKey, id)
      : Number.isInteger(id) && id >= 1 && id <= (await roster()).length;
    const match = typeof photo === 'string' && photo.length <= 350000
      && /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
    if (!validId || !match) {
      return json(res, 400, {error:'Scegli un profilo e una foto JPEG o PNG fino a 256 KB.'});
    }
    const bytes = Buffer.from(match[2], 'base64');
    const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
      && bytes.subarray(-12).toString('hex') === '0000000049454e44ae426082';
    const jpeg = bytes.subarray(0, 3).toString('hex') === 'ffd8ff'
      && bytes.subarray(-2).toString('hex') === 'ffd9';
    if (bytes.length > 262144 || !(match[1] === 'png' ? png : jpeg)) {
      return json(res, 400, {error:'Il file deve essere una foto JPEG o PNG valida fino a 256 KB.'});
    }
    await redis('HSET', teamLogo ? teamLogosKey : photosKey, id, match[1] + ':' + bytes.toString('base64'));
    return json(res, 200, {saved:true});
  }
  if (action === 'createPlayerTeam' || action === 'editPlayerTeam') {
    const name = clean(req.body.name, 80);
    const rawLink = clean(req.body.link, 2048);
    const link = externalLink(rawLink);
    if (!name || (req.body.link && !rawLink) || link === null) {
      return json(res, 400, {error:'Inserisci un nome e, se presente, un link completo http o https.'});
    }
    const creating = action === 'createPlayerTeam';
    const id = creating ? randomUUID() : req.body.id;
    if (typeof id !== 'string' || (!creating && !await redis('HEXISTS', playerTeamsKey, id))) {
      return json(res, 404, {error:'Team non trovato.'});
    }
    await redis('HSET', playerTeamsKey, id, JSON.stringify({name,link}));
    return json(res, creating ? 201 : 200, {saved:true,id});
  }
  if (action === 'removePlayer') {
    const {id} = req.body;
    if (!Number.isInteger(id) || id < 1 || id > (await roster()).length) {
      return json(res, 400, {error:'Giocatore non valido.'});
    }
    await redis('SADD', removedPlayersKey, id);
    return json(res, 200, {saved:true});
  }
  if (action === 'editPlayer') {
    const {id} = req.body;
    const name = clean(req.body.name, 80);
    const nickname = clean(req.body.nickname, 60);
    const rawLink = clean(req.body.link, 2048);
    const players = await roster();
    if (!Number.isInteger(id) || id < 1 || id > players.length || !name ||
        (req.body.nickname && !nickname) || (req.body.link && !rawLink)) {
      return json(res, 400, {error:'Controlla giocatore, nome, nickname e link.'});
    }
    const link = externalLink(rawLink);
    if (link === null) return json(res, 400, {error:'Inserisci un link completo che inizi con https:// o http://.'});
    const teamId = req.body.teamId ?? '';
    if (typeof teamId !== 'string' || (teamId && !await redis('HEXISTS', playerTeamsKey, teamId))) {
      return json(res, 400, {error:'Seleziona un team valido.'});
    }
    await redis('HSET', profilesKey, id, JSON.stringify([name,nickname,link,teamId]));
    return json(res, 200, {saved:true});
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
  const rules = await scoringRules();
  if (rules['deleted:legacy:' + eventId] || rules['deleted:top:' + placement] ||
      rules['legacy:' + eventId]?.enabled === false ||
      (placement && rules['top:' + placement]?.enabled === false)) {
    return json(res, 400, {error:'Evento o piazzamento disattivato.'});
  }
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
      const view = new URL(req.url ?? '/', 'http://localhost').searchParams.get('view');
      if (view === 'account') {
        if (!user) return json(res, 200, {user:null,team:null,admin:false});
        const [own, avatar, removed] = storage ? await Promise.all([
          redis('HGET', teamsKey, user.id),
          user.avatar === undefined ? redis('HGET', avatarsKey, user.id) : user.avatar, removedPlayers()
        ]) : [null,user.avatar,new Set()];
        const team = own ? JSON.parse(own) : null;
        return json(res, 200, {user:{name:user.name,avatar:discordAvatar(user.id, avatar)},
          team:visibleFormation(team, removed),admin});
      }
      const publicView = ['roster','ranking','scores'].includes(view);
      const cache = value => {
        if (!storage) return json(res, 200, value);
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=20');
        return res.status(200).json(value);
      };
      const full = !publicView;
      const includeRanking = full || view === 'ranking';
      const scoringRequest = storage && view !== 'roster' ? Promise.all([
        includeRanking ? redis('HGETALL', teamsKey) : null,
        view !== 'scores' ? redis('HGETALL', legacyResultsKey) : null,
        redis('HGETALL', eventsKey), view !== 'scores' ? redis('HGETALL', resultsKey) : null,
        redis('HGETALL', bonusKey), scoringRules(),
        view !== 'scores' ? redis('HGETALL', topAssignmentsKey) : null,
        includeRanking ? redis('HGETALL', avatarsKey) : null
      ]) : [];
      const popularRequest = storage && view === 'roster' ? redis('HGETALL', teamsKey) : null;
      const rosterRequest = storage && view !== 'scores' ? Promise.all([
        roster(), redis('HKEYS', photosKey), redis('HGETALL', profilesKey),
        redis('HGETALL', playerTeamsKey), redis('HKEYS', teamLogosKey), removedPlayers()
      ]) : [];
      const [rosterData, scoringData, popularTeams] = await Promise.all([rosterRequest, scoringRequest, popularRequest]);
      const [basePlayers = league.players, photoIds = [], profiles, playerTeamRecords, teamLogoIds, removed = new Set()] = rosterData;
      const uploadedLogos = new Set(teamLogoIds ?? []);
      const playerTeams = Object.fromEntries(Object.entries(asMap(playerTeamRecords)).map(([id,value]) => {
        const team = JSON.parse(value);
        const instagram = team.link?.toLowerCase().replace(/\/$/, '');
        const officialLogo = instagram === 'https://www.instagram.com/thefoolstcg'
          ? 'https://ugc.production.linktr.ee/0d261498-920d-4567-ab41-fefce2de7999_de8d9f2e-1.png?io=true&size=avatar-v3_0' : null;
        return [id,{...team, logo:uploadedLogos.has(id) ? '/api/photo?team=' + encodeURIComponent(id) : officialLogo}];
      }));
      const overrides = asMap(profiles);
      const players = basePlayers.map((player,index) => removed.has(index + 1) ? null :
        (overrides[index + 1] ? JSON.parse(overrides[index + 1]) : player));
      const publicRoster = {players, playerTeams, photoIds:(photoIds ?? []).map(Number),
        storage, auth:authReady(), open:isOpen(), captainMultiplier:league.event.captainMultiplier};
      if (view === 'roster') {
        const picks = new Map();
        for (const raw of Object.values(asMap(popularTeams))) {
          const team = JSON.parse(raw);
          if (!validTeam(team, players.length)) continue;
          for (const id of team.players) if (players[id - 1]) picks.set(id, (picks.get(id) ?? 0) + 1);
        }
        const popular = [...picks].sort(([a,countA],[b,countB]) =>
          countB - countA || players[a - 1][0].localeCompare(players[b - 1][0], 'it')
        ).slice(0,3).map(([id,count]) => ({id,count}));
        return cache({...publicRoster,popular});
      }

      const [all, original, extraEvents, results, bonusRecords, rules = {}, directTops, avatarRecords] = scoringData;
      const legacy = legacyEvents(extraEvents).filter(({id}) => !rules['deleted:legacy:' + id]).map(({id,name}) => ({id,name,enabled:true,...rules['legacy:' + id]}));
      const events = legacy.filter(event => event.enabled);
      const tops = Object.entries(placementPoints).filter(([id]) => !rules['deleted:top:' + id]).map(([id,value]) =>
        ({id,name:'Top ' + id.slice(3),points:value,enabled:true,...rules['top:' + id]}));
      const activePoints = Object.fromEntries(tops.filter(top => top.enabled).map(({id,points}) => [id,points]));
      const placementLabels = Object.fromEntries(tops.map(({id,name}) => [id,name]));
      const eventInfo = events.map(({id,name,description,overrides}) => ({id,name,description,overrides}));
      const placementDescriptions = Object.fromEntries(tops.map(({id,description}) => [id,description ?? '']));
      if (view === 'scores') return cache({events:eventInfo, placementPoints:activePoints, placementLabels, placementDescriptions,
        bonuses:Object.values(asMap(bonusRecords)).map(value => JSON.parse(value))});
      const byEvent = Object.fromEntries(events.map(({id}) => [id, {}]));
      if (Object.hasOwn(byEvent, league.event.id)) byEvent[league.event.id] = asMap(original);
      for (const [field, placement] of Object.entries(asMap(results))) {
        const [eventId, id] = field.split(':');
        if (Object.hasOwn(byEvent, eventId)) byEvent[eventId][id] = placement;
      }
      const direct = asMap(directTops);
      const scores = {...league.scores};
      const topPlayers = Object.fromEntries(tops.map(({id}) => [id, new Set()]));
      for (const [id, placement] of Object.entries(asMap(original))) {
        if (Object.hasOwn(topPlayers, placement)) topPlayers[placement].add(Number(id));
      }
      for (const [eventId, placements] of Object.entries(byEvent)) {
        for (const [id, placement] of Object.entries(placements)) {
          if (!Object.hasOwn(activePoints, placement)) continue;
          const value = rules['legacy:' + eventId]?.overrides?.[placement] ?? activePoints[placement];
          if (eventId === league.event.id && !Object.hasOwn(direct, placement + ':' + id)) scores[id] = value;
          else if (eventId === league.event.id) continue;
          else scores[id] = (scores[id] ?? 0) + value;
        }
      }
      for (const [key, assigned] of Object.entries(direct)) {
        const [top,id] = key.split(':');
        if (!Object.hasOwn(topPlayers, top)) continue;
        if (String(assigned) === '1') {
          topPlayers[top].add(Number(id));
          if (Object.hasOwn(activePoints, top)) {
            const originalValue = byEvent[league.event.id]?.[id] === top
              ? rules['legacy:' + league.event.id]?.overrides?.[top] : undefined;
            scores[id] = (scores[id] ?? 0) + (originalValue ?? activePoints[top]);
          }
        } else topPlayers[top].delete(Number(id));
      }
      const bonuses = await Promise.all(Object.entries(asMap(bonusRecords)).map(async ([id,record]) => ({
        id, ...JSON.parse(record), players:(await redis('SMEMBERS', bonusPlayersKey + ':' + id) ?? []).map(Number)
      })));
      for (const bonus of bonuses) {
        for (const id of bonus.players) scores[id] = (scores[id] ?? 0) + bonus.points;
      }
      for (const id of removed) delete scores[id];
      const teams = Object.values(asMap(all)).map(value => JSON.parse(value))
        .filter(team => validTeam(team, players.length));
      const avatars = asMap(avatarRecords);
      const ranking = teams.map(team => ({
        name:team.name, avatar:discordAvatar(team.owner, avatars[team.owner]),
        ...visibleFormation(team, removed), points:points(team, scores)
      })).sort((a,b) => b.points - a.points || Number(Boolean(b.teamName)) - Number(Boolean(a.teamName)) ||
        a.name.localeCompare(b.name, 'it'));
      if (view === 'ranking') return cache({...publicRoster,ranking,scores});
      const own = teams.find(team => team.owner === user?.id);
      return json(res, 200, {user:user ? {name:user.name,avatar:discordAvatar(user.id, user.avatar ?? avatars[user.id])} : null, team:visibleFormation(own, removed),
        ranking, captainMultiplier:league.event.captainMultiplier, open:isOpen(), storage, auth:authReady(), admin, events:events.map(({id,name,description,overrides}) => ({id,name,description,overrides})), bonuses, players, playerTeams, photoIds:(photoIds ?? []).map(Number), byEvent, scores, placementPoints:activePoints, placementLabels, scoringRules:admin ? {tops:tops.map(top => ({...top,players:[...topPlayers[top.id]]})),legacy} : undefined});
    }
    if (req.method !== 'POST') return json(res, 405, {});
    if (!user) return json(res, 401, {error:'Accedi con Discord.'});
    if (req.headers.origin !== origin()) return json(res, 403, {error:'Richiesta non autorizzata.'});
    if (req.body?.action && !admin) return json(res, 403, {error:'Operazione riservata agli amministratori.'});
    if (!storage) return json(res, 503, {error:'Archivio non configurato.'});
    if (req.body?.action) return await manage(req, res);
    const [players, removed] = await Promise.all([roster(), removedPlayers()]);
    const team = req.body;
    if (!validTeam(team, players.length)) return json(res, 400, {error:'Scegli tre giocatori diversi e un capitano.'});
    if (team.players.some(id => removed.has(id))) return json(res, 409, {error:'Un giocatore è stato rimosso dalla rosa. Ricarica la pagina e scegli un sostituto.'});
    if (!isOpen()) return json(res, 409, {error:'Le iscrizioni sono chiuse.'});
    if (team.teamName !== undefined && (typeof team.teamName !== 'string' || team.teamName.trim().length > 30)) {
      return json(res, 400, {error:'Il nome squadra può contenere al massimo 30 caratteri.'});
    }
    await redis('HSET', teamsKey, user.id, JSON.stringify({owner:user.id,name:user.name,
      teamName:team.teamName?.trim() ?? '',players:team.players,captain:team.captain}));
    return json(res, 200, {saved:true});
  } catch {
    return json(res, 503, {error:'Archivio momentaneamente non disponibile. Riprova.'});
  }
}
