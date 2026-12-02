import {discordIdentity} from './discord-identity.js';
import {formationCard, playerName, teamLabel} from './formation-card.js';
import {playerPhoto} from './player-photo.js';
const byId = id => document.getElementById(id);
const read = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Dati non disponibili.');
  return response.json();
};

function showPopular(roster) {
  const list = byId('popular-players');
  const message = byId('popular-empty');
  const popular = roster?.popular ?? [];
  if (!popular.length) {
    message.textContent = roster?.storage ? 'Nessuna squadra iscritta.' : 'I dati delle formazioni non sono disponibili.';
    return;
  }
  const photos = new Set(roster.photoIds);
  list.replaceChildren(...popular.map(({id,count}) => {
    const card = formationCard(roster.players[id - 1], {id,hasPhoto:photos.has(id)});
    const picks = document.createElement('span');
    picks.className = 'formation-points';
    picks.textContent = count + (count === 1 ? ' scelta' : ' scelte');
    card.append(picks);
    return card;
  }));
  list.hidden = false;
  message.hidden = true;
}

async function start() {
  const [config, roster, account] = await Promise.all([
    read('/league.json'), read('/api/league?view=roster').catch(() => null),
    read('/api/league?view=account').catch(() => null)
  ]);
  const {event,players:basePlayers} = config;
  showPopular(roster);
  const access = new URLSearchParams(location.search).get('accesso');
  const notice = byId('notice');
  const status = roster ? {...roster,...account} : account;
  const players = status?.players ?? basePlayers;
  const draftKey = 'fanta:draft:' + event.id;
  let draft;
  try { draft = JSON.parse(sessionStorage.getItem(draftKey)); } catch {}
  if (!Array.isArray(draft?.players) || draft.players.length > event.teamSize ||
      new Set(draft.players.filter(Boolean)).size !== draft.players.filter(Boolean).length ||
      !draft.players.every(id => id === null || (Number.isInteger(id) && players[id-1]))) draft = null;
  const closesAt = event.closesAt ? Date.parse(event.closesAt) : NaN;
  let closed = status?.open === false || Date.now() >= closesAt;
  const formation = closed ? status?.team : (draft ?? status?.team);
  let selected = (formation?.players ?? []).map(id => players[id - 1] ? id : null);
  let captain = selected.includes(formation?.captain) ? formation.captain : null;
  const teamName = byId('team-name');
  teamName.value = typeof formation?.teamName === 'string' ? formation.teamName : status?.team?.teamName ?? '';
  const teamFilter = byId('team-filter');
  const teams = Object.entries(status?.playerTeams ?? {}).sort(([,a],[,b]) => a.name.localeCompare(b.name, 'it'));
  if (teams.length) {
    teamFilter.append(...teams.map(([id,team]) => new Option(team.name,id)));
    teamFilter.hidden = false;
  }
  const feedback = byId('feedback');
  const save = byId('save');
  let saving = false;
  byId('edition').textContent = event.name;
  if (access || !roster) {
    notice.hidden = false;
    notice.textContent = access === 'configurazione' ? 'Il login Discord è in attesa di configurazione.' :
      access ? 'Accesso Discord non riuscito. Riprova.' : 'Il servizio delle squadre è momentaneamente indisponibile.';
  }
  byId('admin-link').hidden = !status?.admin;
  if (status?.user) {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = '/api/auth?action=logout';
    const button = document.createElement('button');
    button.className = 'button';
    button.textContent = 'Esci';
    form.append(button);
    byId('account').replaceChildren(discordIdentity(status.user), form);
  }

  const photoIds = new Set(status?.photoIds ?? []);
  const memberships = new Map(teams.map(([id,team]) => [id, {team, entries:[]}]));
  const independent = {team:null, entries:[]};
  players.forEach((player,index) => {
    if (!player) return;
    const [, , link, teamId] = player;
    const id = index + 1;
    const group = memberships.get(teamId) ?? independent;
    group.entries.push({player,id,priority:Number(Boolean(link)) * 2 + Number(photoIds.has(id))});
  });
  const groups = [...memberships.values(), independent];
  groups.forEach(group => group.entries.sort((a,b) => b.priority - a.priority));

  function refresh() {
    const query = byId('search').value.trim().toLocaleLowerCase('it');
    const list = byId('players');
    list.replaceChildren();
    for (const {team,entries} of groups) {
      const grid = document.createElement('div');
      grid.className = 'players roster-grid';
      for (const {player:[name,nickname,link,teamId],id} of entries) {
        if (teamFilter.value && teamFilter.value !== teamId) continue;
        if (!(name + ' ' + nickname + ' ' + (team?.name ?? '')).toLocaleLowerCase('it').includes(query)) continue;
        const active = selected.includes(id);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'player';
        button.setAttribute('aria-pressed', active);
        button.disabled = saving || closed;
        const portrait = document.createElement('span');
        portrait.className = 'draft-portrait';
        const initials = document.createElement('span');
        initials.className = 'draft-initials';
        initials.setAttribute('aria-hidden', 'true');
        initials.textContent = name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('it');
        portrait.append(initials);
        if (photoIds.has(id)) {
          const image = playerPhoto(id);
          image.width = 224;
          image.height = 224;
          image.addEventListener('error', () => image.remove(), {once:true});
          portrait.append(image);
        }
        const mark = document.createElement('span');
        mark.className = 'draft-mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = active ? '✓' : '+';
        portrait.append(mark);
        const identity = document.createElement('span');
        identity.className = 'draft-identity';
        const label = playerName(name, link);
        identity.append(label);
        if (nickname) {
          const alias = document.createElement('small');
          alias.textContent = nickname;
          identity.append(alias);
        }
        const tile = document.createElement('div');
        tile.className = 'player-tile';
        tile.append(button, identity);
        button.dataset.playerId = id;
        button.setAttribute('aria-label', [name,nickname].filter(Boolean).join(' · '));
        button.append(portrait);
        button.addEventListener('click', () => {
          if (active) {
            selected = selected.map(player => player === id ? null : player);
            if (captain === id) captain = null;
          } else if (selected.filter(Boolean).length >= event.teamSize) {
            feedback.textContent = 'Rimuovi un giocatore per fare spazio.';
            return;
          } else {
            const vacancy = selected.indexOf(null);
            if (vacancy < 0) selected = [...selected,id];
            else selected[vacancy] = id;
          }
          updateDraft();
          list.querySelector('[data-player-id="' + id + '"]')?.focus();
        });
        grid.append(tile);
      }
      if (!grid.childElementCount) continue;
      const section = document.createElement('section');
      section.className = 'roster-group';
      if (team || teams.length) {
        const heading = document.createElement('h3');
        if (team) heading.append(teamLabel(team));
        else heading.textContent = 'Senza team';
        section.append(heading);
      }
      section.append(grid);
      list.append(section);
    }
    if (!list.childElementCount) list.textContent = 'Nessun giocatore trovato.';
    byId('count').textContent = selected.filter(Boolean).length + ' / ' + event.teamSize + ' giocatori';
    byId('selection').replaceChildren(...Array.from({length:event.teamSize}, (_, index) => {
      const id = selected[index];
      const row = formationCard(players[id-1] ?? [], {
        id, team:status?.playerTeams?.[players[id-1]?.[3]], hasPhoto:status?.photoIds?.includes(id), captain:Boolean(id && captain === id)
      });
      if (!id || captain === id) return row;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Nomina capitano';
      button.disabled = saving || closed;
      button.setAttribute('aria-pressed', captain === id);
      button.setAttribute('aria-label', 'Capitano: ' + (players[id-1][1] || players[id-1][0]));
      button.onclick = () => {
        captain = id;
        updateDraft();
        const card = byId('selection').children[index];
        card.tabIndex = -1;
        card.focus();
      };
      row.append(button);
      return row;
    }));
    teamName.disabled = saving || closed;
    save.disabled = saving || closed || selected.filter(Boolean).length !== event.teamSize || !captain;
    save.textContent = saving ? 'Salvataggio…' : status?.user ? 'Salva formazione' : 'Accedi e salva';
  }
  function formationPayload() {
    return {players:selected,captain,teamName:teamName.value.trim()};
  }
  function persistDraft() {
    try { sessionStorage.setItem(draftKey, JSON.stringify(formationPayload())); } catch {}
  }
  function updateDraft() {
    persistDraft();
    feedback.textContent = '';
    refresh();
  }
  teamName.addEventListener('input', persistDraft);
  byId('search').addEventListener('input',refresh);
  teamFilter.addEventListener('change',refresh);
  const deadlineLabel = Number.isFinite(closesAt)
    ? 'Chiusura: ' + new Intl.DateTimeFormat('it-IT',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Rome'}).format(closesAt)
    : 'Iscrizioni aperte';
  byId('deadline').textContent = closed ? 'Iscrizioni chiuse' : deadlineLabel;
  if (!closed && Number.isFinite(closesAt)) {
    const countdown = byId('countdown');
    countdown.hidden = false;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((closesAt - Date.now()) / 1000));
      for (const [id,value] of [
        ['days', Math.floor(remaining / 86400)], ['hours', Math.floor(remaining / 3600) % 24],
        ['minutes', Math.floor(remaining / 60) % 60], ['seconds', remaining % 60]
      ]) byId(id).textContent = String(value).padStart(2, '0');
      if (!remaining) {
        clearInterval(interval);
        closed = true;
        countdown.hidden = true;
        byId('deadline').textContent = 'Iscrizioni chiuse';
        refresh();
      }
    };
    const interval = setInterval(tick, 1000);
    tick();
  }
  save.onclick = async () => {
    if (!status?.user) {
      if (status?.auth === false) { feedback.textContent = 'Il login Discord è in attesa di configurazione.'; return; }
      location.assign('/api/auth');
      return;
    }
    saving = true;
    feedback.textContent = '';
    refresh();
    try {
      const response = await fetch('/api/league',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(formationPayload())});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Salvataggio non riuscito.');
      try { sessionStorage.removeItem(draftKey); } catch {}
      feedback.textContent = 'Formazione salvata.';
    } catch (error) { feedback.textContent = error.message; }
    finally { saving = false; refresh(); }
  };
  for (const rule of ['Accedi con Discord.', 'Scegli ' + event.teamSize + ' giocatori diversi e nomina un capitano.',
    'Salva la formazione prima della chiusura delle iscrizioni.',
    'Somma i punti dei giocatori. I punti del capitano valgono ×' + event.captainMultiplier + '.']) {
    const item = document.createElement('li');
    item.textContent = rule;
    byId('rules').append(item);
  }
  refresh();
}
start().catch(() => {
  byId('notice').hidden = false;
  byId('notice').textContent = 'Impossibile caricare la lega. Ricarica la pagina.';
});
