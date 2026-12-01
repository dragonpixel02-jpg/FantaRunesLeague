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

export function points(team, scores = league.scores) {
  return team.players.reduce((total, id) => total + (scores[id] ?? 0) *
    (id === team.captain ? league.event.captainMultiplier : 1), 0);
}

export const photosKey = 'fanta:photos:' + league.event.id;
export const teamLogosKey = 'fanta:team-logos:' + league.event.id;
