const byId = id => document.getElementById(id);
const read = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Dati delle squadre non disponibili.');
  return response.json();
};

async function start() {
  const {players} = await read('/league.json');
  const label = id => players[id - 1][1] || players[id - 1][0];
  const player = byId('player');
  const placement = byId('placement');
  const status = byId('status');
  const feedback = byId('feedback');
  let state;
  function render() {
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
        members.append(row);
      }
      card.append(title, total, members);
      return card;
    }));
    if (state.user) byId('account').textContent = state.user.name;
    byId('admin').hidden = !state.admin;
  }
  state = await read('/api/league');
  render();
  const rules = Object.entries(state.placementPoints).map(([key, points]) => [key, 'Top ' + key.slice(3) + ' · ' + points + ' pt']);
  byId('rules').replaceChildren(...rules.map(([, title]) => {
    const row = document.createElement('li');
    row.textContent = title;
    return row;
  }));
  if (!state.admin) return;
  player.replaceChildren(...players.map((_, index) => new Option(label(index + 1), index + 1)));
  placement.replaceChildren(new Option('Nessun piazzamento', ''), ...rules.map(([key,title]) => new Option(title,key)));
  const showPlacement = () => { placement.value = state.placements[player.value] ?? ''; };
  player.addEventListener('change', showPlacement);
  showPlacement();
  const form = byId('placement-form');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const id = Number(player.value);
    const value = placement.value;
    const controls = Array.from(form.elements);
    controls.forEach(control => { control.disabled = true; });
    feedback.textContent = 'Salvataggio…';
    try {
      const response = await fetch('/api/league', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'placement',id,placement:value})
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Salvataggio non riuscito.');
      state = await read('/api/league');
      render();
      showPlacement();
      feedback.textContent = 'Piazzamento salvato.';
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      controls.forEach(control => { control.disabled = false; });
    }
  });
}
start().catch(error => { byId('status').textContent = error.message; });
