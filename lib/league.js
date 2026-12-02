import league from '../public/league.json' with { type: 'json' };
export { league };

export function isOpen(now = Date.now()) {
  return !league.event.closesAt || now < Date.parse(league.event.closesAt);
}

export function validTeam(team, rosterSize = league.players.length) {
  return Array.isArray(team?.players) &&
    team.players.length === league.event.teamSize &&
    new Set(team.players).size === team.players.length &&
    team.players.every(id => Number.isInteger(id) && id >= 1 && id <= rosterSize) &&
    team.players.includes(team.captain);
}

export const placementPoints = {top16:5, top8:15, top4:30, top2:50, top1:75};

export function roundPoints(value) {
  return Math.round(value * 100) / 100;
}

export function validPoints(value) {
  return Number.isFinite(value) && Math.abs(value) <= 10000 && roundPoints(value) === value;
}

export function points(team, scores = league.scores) {
  return team.players.reduce((total, id) => total + Math.round((scores[id] ?? 0) * 100) *
    (id === team.captain ? league.event.captainMultiplier : 1), 0) / 100;
}

export const photosKey = 'fanta:photos:' + league.event.id;
export const teamLogosKey = 'fanta:team-logos:' + league.event.id;
