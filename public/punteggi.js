import {formatPoints} from './format-points.js';
import {discordIdentity} from './discord-identity.js';
const byId = id => document.getElementById(id);

const topIcons = {top16:'🎟️',top8:'⚔️',top4:'🥉',top2:'🥈',top1:'🏆'};
const eventIcons = {
  'gatto babuzze':'🐱', "sick's heaven":'🎙️', 'triade piccante':'🌶️',
  "abbraccio con l’host":'🫂', 'quota rosa':'🎀', cheater:'🚫',
  'rip prime':'🎫', drop:'🚪', 'timido in streaming':'🙈', 'no cap':'🧢',
  'grande vittoria per gli hge':'📣', 'er della special':'🖐️', mindsettata:'🃏'
};

function eventCard({name, points, icon, description, featured = false}) {
  const item = document.createElement('li');
  item.className = 'event-score-card';
  if (featured) item.classList.add('event-score-featured');
  if (points < 0) item.classList.add('event-score-negative');

  const ornament = document.createElement('span');
  ornament.className = 'event-score-icon';
  ornament.setAttribute('aria-hidden', 'true');
  ornament.textContent = icon;
  const title = document.createElement('h3');
  title.textContent = name;
  const heading = document.createElement('div');
  heading.className = 'event-card-heading';
  heading.append(ornament, title);
  item.append(heading);

  if (description) {
    const detail = document.createElement('p');
    detail.className = 'event-description';
    detail.textContent = description;
    item.append(detail);
  }
  const score = document.createElement('p');
  score.className = 'event-card-score';
  const value = document.createElement('strong');
  value.textContent = (points > 0 ? '+' : '') + formatPoints(points);
  score.append(value, ' pt');
  item.append(score);
  return item;
}

function eventGroup(name, cards, kind, description) {
  const section = document.createElement('section');
  section.className = 'event-score-group';
  const title = document.createElement('h2');
  title.textContent = name;
  section.append(title);
  if (description) {
    const detail = document.createElement('p');
    detail.className = 'event-description';
    detail.textContent = description;
    section.append(detail);
  }
  const list = document.createElement('ul');
  list.className = 'event-cards event-cards-' + kind;
  list.append(...cards.map(eventCard));
  section.append(list);
  return section;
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
  const tops = Object.entries(state.placementPoints).map(([id, points]) => ({
    id, name:state.placementLabels[id], points, icon:topIcons[id] ?? '🏅',
    featured:id === 'top1', description:state.placementDescriptions?.[id]
  }));
  const bonusCards = state.bonuses.map(bonus => ({
    ...bonus, icon:eventIcons[bonus.name.toLowerCase().replaceAll("'", '’')] ??
      eventIcons[bonus.name.toLowerCase()] ?? (bonus.points < 0 ? '⚠️' : '✨')
  }));
  const groups = [
    ['Top', tops, 'tops'],
    ['Bonus', bonusCards.filter(card => card.points >= 0), 'bonus'],
    ['Penalità', bonusCards.filter(card => card.points < 0), 'penalties']
  ].filter(([,cards]) => cards.length).map(([name,cards,kind]) => eventGroup(name,cards,kind));
  for (const event of state.events) {
    if (!event.description && !tops.some(({id}) => Object.hasOwn(event.overrides ?? {}, id))) continue;
    groups.push(eventGroup(event.name, tops.map(card => ({
      ...card, points:event.overrides?.[card.id] ?? card.points
    })), 'tops', event.description));
  }
  byId('event-cards').replaceChildren(...groups);
  byId('status').textContent = groups.length ? '' : 'Nessun evento attivo.';
}

start().catch(error => { byId('status').textContent = error.message; });
