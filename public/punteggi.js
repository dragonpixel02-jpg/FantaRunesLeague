import {formatPoints} from './format-points.js';
import {discordIdentity} from './discord-identity.js';
const byId = id => document.getElementById(id);

function eventCard(name, points, featured, description) {
  const item = document.createElement('li');
  item.className = 'event-score-card';
  if (featured) item.classList.add('event-score-featured');

  const ornament = document.createElement('span');
  ornament.className = 'event-score-gem';
  ornament.setAttribute('aria-hidden', 'true');

  const title = document.createElement('h2');
  title.textContent = name;
  const score = document.createElement('p');
  const value = document.createElement('strong');
  value.textContent = formatPoints(points);
  score.append(value, ' pt');
  item.append(ornament, title);
  if (description) {
    const detail = document.createElement('p');
    detail.className = 'event-description';
    detail.textContent = description;
    item.append(detail);
  }
  item.append(score);
  return item;
}

async function start() {
  const [response, account] = await Promise.all([
    fetch('/api/league?view=scores'),
    fetch('/api/league?view=account').then(result => result.ok ? result.json() : null).catch(() => null)
  ]);
  if (!response.ok) throw new Error('Punti degli eventi non disponibili.');
  const state = await response.json();
  byId('admin-link').hidden = !account?.admin;
  if (account?.user) byId('account').replaceChildren(discordIdentity(account.user));
  const tops = Object.entries(state.placementPoints).map(([id, points]) =>
    eventCard(state.placementLabels[id], points, id === 'top1', state.placementDescriptions?.[id]));
  const bonuses = state.bonuses.map(({name,points,description}) => eventCard(name, points, false, description));
  const cards = [...tops, ...bonuses];
  byId('event-cards').replaceChildren(...cards);
  const eventTables = state.events.filter(event => event.description || Object.keys(event.overrides ?? {}).some(id =>
    Object.hasOwn(state.placementPoints, id))).map(event => {
    const section = document.createElement('section');
    section.className = 'panel lower';
    const title = document.createElement('h2');
    title.textContent = event.name;
    const list = document.createElement('ul');
    list.className = 'event-cards';
    for (const [id, points] of Object.entries(state.placementPoints)) {
      list.append(eventCard(state.placementLabels[id], event.overrides?.[id] ?? points, id === 'top1'));
    }
    section.append(title);
    if (event.description) {
      const detail = document.createElement('p');
      detail.className = 'event-description';
      detail.textContent = event.description;
      section.append(detail);
    }
    section.append(list);
    return section;
  });
  byId('event-cards').after(...eventTables);
  byId('status').textContent = cards.length || eventTables.length ? '' : 'Nessun evento attivo.';
}

start().catch(error => { byId('status').textContent = error.message; });
