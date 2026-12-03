import {formatPoints} from './format-points.js';
import {playerPhoto} from './player-photo.js';

export function playerName(name, link) {
  const label = document.createElement('strong');
  if (link) {
    const anchor = document.createElement('a');
    anchor.className = 'player-name-link';
    anchor.href = link;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.textContent = name;
    label.append(anchor);
  } else label.textContent = name;
  return label;
}

export function teamLabel(team) {
  const label = playerName(team.name, team.link);
  label.className = 'player-team';
  if (team.logo) {
    const logo = document.createElement('img');
    logo.className = 'team-logo';
    logo.src = team.logo;
    logo.alt = '';
    logo.width = 24;
    logo.height = 24;
    logo.loading = 'lazy';
    logo.referrerPolicy = 'no-referrer';
    logo.addEventListener('error', () => logo.remove(), {once:true});
    (label.querySelector('a') ?? label).prepend(logo);
  }
  return label;
}

export function formationCard([name, nickname, link], {id, hasPhoto, captain = false, points, team}) {
  const card = document.createElement('li');
  card.className = 'formation-card';
  if (!name) card.classList.add('formation-empty');
  if (captain) card.classList.add('formation-captain');

  const portrait = document.createElement('div');
  portrait.className = 'draft-portrait';
  const initials = document.createElement('span');
  initials.className = 'draft-initials';
  initials.setAttribute('aria-hidden', 'true');
  initials.textContent = name ? name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('it') : '+';
  portrait.append(initials);
  if (hasPhoto) {
    const image = playerPhoto(id);
    image.width = 224;
    image.height = 224;
    image.addEventListener('error', () => image.remove(), {once:true});
    portrait.append(image);
  }

  const identity = document.createElement('div');
  identity.className = 'draft-identity';
  const label = playerName(name || 'Posto libero', link);
  identity.append(label);
  if (nickname) {
    const alias = document.createElement('small');
    alias.textContent = nickname;
    identity.append(alias);
  }
  if (team) identity.append(teamLabel(team));
  card.append(portrait, identity);

  if (captain) {
    const badge = document.createElement('span');
    badge.className = 'captain-badge';
    badge.textContent = id === 18 ? '♛ Captain' : '♛ Capitano';
    card.append(badge);
  }
  if (points !== undefined) {
    const score = document.createElement('span');
    score.className = 'formation-points';
    score.textContent = formatPoints(points) + ' pt';
    card.append(score);
  }
  return card;
}
