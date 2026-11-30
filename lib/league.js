import league from '../public/league.json' with { type: 'json' };
export { league };

export function isOpen(now = Date.now()) {
  return !league.event.closesAt || now < Date.parse(league.event.closesAt);
}

export function validTeam(team) {
  return Array.isArray(team?.players) &&
    team.players.length === league.event.teamSize &&
    new Set(team.players).size === team.players.length &&
    team.players.every(id => Number.isInteger(id) && id >= 1 && id <= league.players.length) &&
    team.players.includes(team.captain);
}

export function points(team) {
  return team.players.reduce((total, id) => total + (league.scores[id] ?? 0) *
    (id === team.captain ? league.event.captainMultiplier : 1), 0);
}
