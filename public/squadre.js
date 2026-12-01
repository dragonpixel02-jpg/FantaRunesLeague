import {playerPhoto} from './player-photo.js';
const byId = id => document.getElementById(id);
const read = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Dati delle squadre non disponibili.');
  return response.json();
};

async function start() {
  const state = await read('/api/league');
  const label = id => state.players[id - 1][1] || state.players[id - 1][0];
  byId('admin-link').hidden = !state.admin;
  const status = byId('status');
  status.textContent = !state.storage ? 'Archivio delle squadre non disponibile.' :
      state.ranking.length ? '' : 'Nessuna squadra salvata.';
  byId('teams').replaceChildren(...state.ranking.map(team => {
      const card = document.createElement('article');
      card.className = 'panel';
      const title = document.createElement('h3');
      title.textContent = team.name;
      const total = document.createElement('strong');
      total.textContent = team.points + ' pt';
      const members = document.createElement('ul');
      for (const id of team.players) {
        const row = document.createElement('li');
        row.textContent = label(id) + (id === team.captain ? ' (capitano)' : '') +
          ' · ' + (state.scores[id] ?? 0) + ' pt';
        if (state.photoIds?.includes(id)) {
          row.classList.add('player-identity');
          row.prepend(playerPhoto(id));
        }
        members.append(row);
      }
      card.append(title, total, members);
      return card;
    }));
  if (state.user) byId('account').textContent = state.user.name;
  const rules = [...Object.entries(state.placementPoints).map(([key, points]) => [key, state.placementLabels[key] + ' · ' + points + ' pt']), ...state.bonuses.map(bonus => [bonus.id, bonus.name + ' · ' + bonus.points + ' pt'])];
  byId('rules').replaceChildren(...rules.map(([, title]) => {
    const row = document.createElement('li');
    row.textContent = title;
    return row;
  }));
}
start().catch(error => { byId('status').textContent = error.message; });
