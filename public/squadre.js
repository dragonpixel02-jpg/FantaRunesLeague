import {discordIdentity} from './discord-identity.js';
import {formationCard} from './formation-card.js';
const byId = id => document.getElementById(id);
const read = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Dati delle squadre non disponibili.');
  return response.json();
};

async function start() {
  const [state, account] = await Promise.all([
    read('/api/league?view=ranking'),
    read('/api/league?view=account').catch(() => null)
  ]);
  byId('admin-link').hidden = !account?.admin;
  const status = byId('status');
  status.textContent = !state.storage ? 'Archivio delle squadre non disponibile.' :
      state.ranking.length ? '' : 'Nessuna squadra salvata.';
  const count = byId('team-count');
  count.hidden = !state.ranking.length;
  count.textContent = state.ranking.length + (state.ranking.length === 1 ? ' squadra iscritta' : ' squadre iscritte');
  let position = 0;
  byId('teams').replaceChildren(...state.ranking.map((team, index) => {
      if (index === 0 || state.ranking[index - 1].points !== team.points) position = index + 1;
      const card = document.createElement('article');
      card.className = 'team-lineup';
      const heading = document.createElement('header');
      heading.className = 'team-lineup-heading';
      const title = document.createElement('h3');
      title.append(discordIdentity(team));
      const total = document.createElement('strong');
      total.className = 'team-total';
      total.textContent = team.points + ' pt';
      const rank = document.createElement('span');
      rank.className = 'team-position';
      rank.textContent = position + '°';
      rank.setAttribute('aria-label', 'Posizione ' + position);
      heading.append(rank, title, total);
      const members = document.createElement('ul');
      members.className = 'formation-grid';
      for (const id of team.players) {
        const captain = id === team.captain;
        members.append(formationCard(state.players[id - 1], {
          id, captain, team:state.playerTeams?.[state.players[id - 1][3]], hasPhoto:state.photoIds?.includes(id),
          points:(state.scores[id] ?? 0) * (captain ? state.captainMultiplier : 1)
        }));
      }
      card.append(heading, members);
      return card;
    }));
  if (account?.user) byId('account').replaceChildren(discordIdentity(account.user));

}
start().catch(error => { byId('status').textContent = error.message; });
