import {formationCard} from './formation-card.js';
import {playerPhoto} from './player-photo.js';
const byId = id => document.getElementById(id);
const read = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Dati non disponibili.');
  return response.json();
};

async function start() {
  const {event,players:basePlayers,scores} = await read('/league.json');
  const access = new URLSearchParams(location.search).get('accesso');
  const notice = byId('notice');
  const status = await read('/api/league').catch(() => null);
  const players = status?.players ?? basePlayers;
  const draftKey = 'fanta:draft:' + event.id;
  let draft;
  try { draft = JSON.parse(sessionStorage.getItem(draftKey)); } catch {}
  if (!Array.isArray(draft?.players) || draft.players.length > event.teamSize ||
      new Set(draft.players).size !== draft.players.length ||
      !draft.players.every(id => Number.isInteger(id) && players[id-1])) draft = null;
  const closesAt = event.closesAt ? Date.parse(event.closesAt) : NaN;
  let closed = status?.open === false || Date.now() >= closesAt;
  let selected = (closed ? status?.team : (draft ?? status?.team))?.players ?? [];
  let captain = (closed ? status?.team : (draft ?? status?.team))?.captain ?? null;
  const feedback = byId('feedback');
  const save = byId('save');
  let saving = false;
  byId('edition').textContent = event.name;
  if (access || !status) {
    notice.hidden = false;
    notice.textContent = access === 'configurazione' ? 'Il login Discord è in attesa di configurazione.' :
      access ? 'Accesso Discord non riuscito. Riprova.' : 'Il servizio delle squadre è momentaneamente indisponibile.';
  }
  byId('admin-link').hidden = !status?.admin;
  const events = byId('scoring-events');
  for (const event of [...(status?.events ?? []), ...(status?.bonuses ?? [])]) {
    const item = document.createElement('li');
    item.textContent = event.name + (event.points === undefined ? '' : ' · ' + event.points + ' pt');
    events.append(item);
  }
  if (status?.user) {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = '/api/auth?action=logout';
    const button = document.createElement('button');
    button.className = 'button';
    button.textContent = 'Esci';
    form.append(button);
    byId('account').replaceChildren(document.createTextNode(status.user.name + ' '), form);
  }

  function refresh() {
    const query = byId('search').value.trim().toLocaleLowerCase('it');
    const list = byId('players');
    list.replaceChildren();
    players.forEach(([name,nickname], index) => {
      if (!(name + ' ' + nickname).toLocaleLowerCase('it').includes(query)) return;
      const id = index + 1;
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
      if (status?.photoIds?.includes(id)) {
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
      const label = document.createElement('strong');
      label.textContent = name;
      identity.append(label);
      if (nickname) {
        const alias = document.createElement('small');
        alias.textContent = nickname;
        identity.append(alias);
      }
      button.append(portrait, identity);
      button.addEventListener('click', () => {
        if (active) {
          selected = selected.filter(player => player !== id);
          if (captain === id) captain = null;
        } else if (selected.length >= event.teamSize) {
          feedback.textContent = 'Rimuovi un giocatore per fare spazio.';
          return;
        } else selected = [...selected,id];
        const position = Array.from(list.children).indexOf(button);
        updateDraft();
        list.children[position]?.focus();
      });
      list.append(button);
    });
    if (!list.childElementCount) list.textContent = 'Nessun giocatore trovato.';
    byId('count').textContent = selected.length + ' / ' + event.teamSize + ' giocatori';
    byId('selection').replaceChildren(...Array.from({length:event.teamSize}, (_, index) => {
      const id = selected[index];
      const row = formationCard(players[id-1] ?? [], {
        id, hasPhoto:status?.photoIds?.includes(id), captain:Boolean(id && captain === id)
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
    save.disabled = saving || closed || selected.length !== event.teamSize || !captain;
    save.textContent = saving ? 'Salvataggio…' : status?.user ? 'Salva formazione' : 'Accedi e salva';
  }
  function updateDraft() {
    try { sessionStorage.setItem(draftKey, JSON.stringify({players:selected,captain})); } catch {}
    feedback.textContent = '';
    refresh();
  }
  byId('search').addEventListener('input',refresh);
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
      const response = await fetch('/api/league',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({players:selected,captain})});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Salvataggio non riuscito.');
      try { sessionStorage.removeItem(draftKey); } catch {}
      feedback.textContent = 'Formazione salvata.';
    } catch (error) { feedback.textContent = error.message; }
    finally { saving = false; refresh(); }
  };
  if (status?.ranking.length) {
    const list = document.createElement('ol');
    status.ranking.forEach(row => {
      const item = document.createElement('li');
      item.textContent = row.name + ' · ' + row.points + ' pt';
      list.append(item);
    });
    byId('ranking').replaceChildren(list);
  }
  for (const [id,score] of Object.entries(status?.scores ?? scores)) {
    const player = players[Number(id)-1];
    if (!player) continue;
    const item = document.createElement('li');
    item.textContent = (player[1] || player[0]) + ' · ' + score + ' pt';
    byId('player-points').append(item);
  }
  byId('scores').hidden = !byId('player-points').children.length;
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
