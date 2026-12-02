import {formatPoints} from './format-points.js';
import {discordIdentity} from './discord-identity.js';
import {formationCard, playerName} from './formation-card.js';
const byId = id => document.getElementById(id);
const read = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Dati delle squadre non disponibili.');
  return response.json();
};

function renderPlayerRankings(state) {
  const picks = new Map();
  const captains = new Map();
  for (const team of state.ranking) {
    for (const id of team.players) if (id) picks.set(id, (picks.get(id) ?? 0) + 1);
    if (team.captain) captains.set(team.captain, (captains.get(team.captain) ?? 0) + 1);
  }
  const metrics = [
    {title:'Più scelti', values:picks, unit:value => value === 1 ? 'squadra' : 'squadre', empty:'Nessuna formazione salvata.'},
    {title:'Più scelti come capitano', values:captains, unit:value => value === 1 ? 'nomina' : 'nomine', empty:'Nessun capitano nominato.'},
    {title:'Migliori punteggi', values:new Map(Object.entries(state.scores).map(([id,score]) => [Number(id),score])),
      unit:() => 'pt', empty:'Nessun punto assegnato.'}
  ];
  const panels = metrics.map(({title,values,unit,empty}) => {
    const panel = document.createElement('article');
    panel.className = 'player-ranking-panel';
    const heading = document.createElement('h3');
    heading.textContent = title;
    panel.append(heading);
    const entries = state.players.flatMap((player, index) => {
      if (!player) return [];
      const [name,nickname,link] = player;
      return [{name,nickname,link,value:values.get(index + 1) ?? 0}];
    })
      .filter(({value}) => value !== 0)
      .sort((a,b) => b.value - a.value || a.name.localeCompare(b.name, 'it'));
    if (!entries.length) {
      const message = document.createElement('p');
      message.textContent = empty;
      panel.append(message);
      return panel;
    }
    const list = document.createElement('ol');
    let position = 0;
    for (const [index,entry] of entries.entries()) {
      if (index === 0 || entry.value !== entries[index - 1].value) position = index + 1;
      const row = document.createElement('li');
      const rank = document.createElement('span');
      rank.className = 'player-rank-position';
      rank.textContent = position + '°';
      rank.setAttribute('aria-label', 'Posizione ' + position);
      const identity = document.createElement('span');
      identity.className = 'player-rank-identity';
      identity.append(playerName(entry.name, entry.link));
      if (entry.nickname) {
        const alias = document.createElement('small');
        alias.textContent = entry.nickname;
        identity.append(alias);
      }
      const value = document.createElement('strong');
      value.className = 'player-rank-value';
      value.textContent = formatPoints(entry.value) + ' ' + unit(entry.value);
      row.append(rank, identity, value);
      list.append(row);
    }
    panel.append(list);
    return panel;
  });
  document.getElementById('player-rankings').replaceChildren(...panels);
  byId('player-ranking-status').textContent = '';
}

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
  if (state.storage) renderPlayerRankings(state);
  else byId('player-ranking-status').textContent = 'Archivio delle squadre non disponibile.';
  let position = 0;
  byId('teams').replaceChildren(...state.ranking.map((team, index) => {
      if (index === 0 || state.ranking[index - 1].points !== team.points) position = index + 1;
      const card = document.createElement('article');
      card.className = 'team-lineup';
      const heading = document.createElement('header');
      heading.className = 'team-lineup-heading';
      const title = document.createElement('h3');
      if (team.teamName) title.append(document.createTextNode(team.teamName));
      const owner = discordIdentity(team);
      if (team.teamName) owner.classList.add('team-owner');
      title.append(owner);
      const total = document.createElement('strong');
      total.className = 'team-total';
      total.textContent = formatPoints(team.points) + ' pt';
      const rank = document.createElement('span');
      rank.className = 'team-position';
      rank.textContent = position + '°';
      rank.setAttribute('aria-label', 'Posizione ' + position);
      heading.append(rank, title, total);
      const members = document.createElement('ul');
      members.className = 'formation-grid';
      for (const id of team.players) {
        const captain = Boolean(id && id === team.captain);
        members.append(formationCard(state.players[id - 1] ?? [], {
          id, captain, team:state.playerTeams?.[state.players[id - 1]?.[3]], hasPhoto:state.photoIds?.includes(id),
          points:id ? (state.scores[id] ?? 0) * (captain ? state.captainMultiplier : 1) : undefined
        }));
      }
      card.append(heading, members);
      return card;
    }));
  if (account?.user) byId('account').replaceChildren(discordIdentity(account.user));

}
start().catch(error => {
  byId('status').textContent = error.message;
  byId('player-ranking-status').textContent = error.message;
});
