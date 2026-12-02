import {formatPoints} from './format-points.js';
import {discordIdentity} from './discord-identity.js';
const byId = id => document.getElementById(id);
const photoForm = byId('photo-form');
const photoPlayer = photoForm.elements.namedItem('id');
const editPlayerForm = byId('edit-player-form');
const editPlayer = editPlayerForm.elements.namedItem('id');
const teamForm = byId('player-team-form');
const teamEditor = teamForm.elements.namedItem('teamId');
const playerTeam = editPlayerForm.elements.namedItem('teamId');
const teamLogoForm = byId('team-logo-form');
const forms = [...document.querySelectorAll('.admin-form')];
const assignForm = byId('bonus-assign');
const bonusPlayer = assignForm.elements.namedItem('id');
const scoringForm = byId('scoring-form');
const scoringField = scoringForm.elements.namedItem('rule');
let state;

function scoringRules() {
  const withKind = (rules, kind) => rules.map(rule => ({...rule,kind,key:kind + ':' + rule.id}));
  return [
    ...withKind(state.scoringRules.tops, 'top'),
    ...withKind(state.scoringRules.legacy, 'legacy'),
    ...withKind(state.bonuses, 'bonus')
  ].sort((a,b) => a.name.localeCompare(b.name, 'it', {numeric:true}));
}

function selectedRule() {
  return scoringRules().find(item => item.key === scoringField.value);
}

function showBonusAssignment() {
  const rule = selectedRule();
  const assigned = assignForm.elements.namedItem('assigned');
  const placement = assignForm.elements.namedItem('placement');
  byId('legacy-result').hidden = rule?.kind !== 'legacy';
  byId('direct-assignment').hidden = rule?.kind === 'legacy';
  if (rule?.kind === 'legacy') {
    placement.replaceChildren(new Option('Nessun risultato', ''), ...Object.entries(state.placementPoints).map(([id,points]) =>
      new Option(state.placementLabels[id] + ' · ' + formatPoints(rule.overrides?.[id] ?? points) + ' pt', id)));
    placement.value = state.byEvent[rule.id]?.[bonusPlayer.value] ?? '';
  } else assigned.value = rule?.players?.includes(Number(bonusPlayer.value)) ? 'yes' : 'no';
}

function readPoints(value) {
  const text = value.trim().replace('−', '-');
  return /^[+-]?(?:\d+(?:[.,]\d{1,2})?|[.,]\d{1,2})$/.test(text)
    ? Number(text.replace(',', '.')) : null;
}

function editPoints(value) {
  return String(value).replace('.', ',');
}

function showScoringRule() {
  const rule = selectedRule();
  byId('event-edit-fields').hidden = !rule;
  assignForm.hidden = !rule || rule.enabled === false;
  if (!rule) return;
  scoringForm.elements.namedItem('name').value = rule.name;
  scoringForm.elements.namedItem('description').value = rule.description ?? '';
  const points = scoringForm.elements.namedItem('points');
  const legacy = rule.kind === 'legacy';
  byId('scoring-points').hidden = legacy;
  points.required = !legacy;
  points.value = legacy ? '' : editPoints(rule.points);
  byId('scoring-status').hidden = rule.kind === 'bonus';
  const overrides = byId('override-fields');
  byId('scoring-overrides').hidden = !legacy;
  overrides.replaceChildren(...(legacy ? state.scoringRules.tops.map(item => {
    const label = document.createElement('label');
    label.textContent = item.name;
    const input = document.createElement('input');
    input.inputMode = 'decimal';
    input.maxLength = 12;
    input.name = 'override:' + item.id;
    input.placeholder = editPoints(item.points);
    input.value = rule.overrides?.[item.id] === undefined ? '' : editPoints(rule.overrides[item.id]);
    label.append(input);
    return label;
  }) : []));
  scoringForm.elements.namedItem('enabled').value = rule.enabled === false ? 'no' : 'yes';
  showBonusAssignment();
}

async function request(options) {
  const response = await fetch('/api/league', options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Operazione non riuscita.');
  return data;
}

function showPlayer() {
  const [name = '', nickname = '', link = '', teamId = ''] = state.players[Number(editPlayer.value) - 1] ?? [];
  for (const [field,value] of Object.entries({name,nickname,link,teamId})) {
    editPlayerForm.elements.namedItem(field).value = value;
  }
}

function showTeam() {
  const team = state.playerTeams[teamEditor.value];
  teamForm.elements.namedItem('name').value = team?.name ?? '';
  teamForm.elements.namedItem('link').value = team?.link ?? '';
  teamLogoForm.hidden = !team;
  teamLogoForm.elements.namedItem('photo').value = '';
  teamForm.querySelector('button').textContent = team ? 'Salva team' : 'Crea team';
}

function render(selectedKey = scoringField.value) {
  const selectedBonusPlayer = bonusPlayer.value;
  const options = state.players.flatMap((player, index) => {
    if (!player) return [];
    const [name,nickname] = player;
    return [new Option(nickname ? name + ' · ' + nickname : name, index + 1)];
  });
  bonusPlayer.replaceChildren(...options);
  if (options.some(option => option.value === selectedBonusPlayer)) bonusPlayer.value = selectedBonusPlayer;
  const selectedPhotoPlayer = photoPlayer.value;
  photoPlayer.replaceChildren(...options.map(option => option.cloneNode(true)));
  if (options.some(option => option.value === selectedPhotoPlayer)) photoPlayer.value = selectedPhotoPlayer;
  const selectedEditor = editPlayer.value;
  editPlayer.replaceChildren(...options.map(option => option.cloneNode(true)));
  if (options.some(option => option.value === selectedEditor)) editPlayer.value = selectedEditor;
  const selectedTeam = teamEditor.value;
  const teams = Object.entries(state.playerTeams).sort(([,a],[,b]) => a.name.localeCompare(b.name, 'it'));
  const teamOptions = () => teams.map(([id,team]) => new Option(team.name,id));
  teamEditor.replaceChildren(new Option('Nuovo team',''), ...teamOptions());
  playerTeam.replaceChildren(new Option('Nessun team',''), ...teamOptions());
  teamEditor.value = selectedTeam;
  showTeam();
  showPlayer();
  const rules = scoringRules();
  scoringField.replaceChildren(...rules.map(rule => new Option(
    rule.name + (rule.enabled === false ? ' (disattivato)' : ''), rule.key)));
  if (!rules.length) scoringField.append(new Option('Nessun evento', ''));
  if (rules.some(rule => rule.key === selectedKey)) scoringField.value = selectedKey;
  showScoringRule();
}

async function save(form, body, success) {
  const controls = forms.flatMap(item => [...item.elements]);
  controls.forEach(control => { control.disabled = true; });
  const feedback = form.querySelector('[role=status]');
  feedback.textContent = 'Salvataggio…';
  try {
    const result = await request({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    state = await request();
    if (body.action === 'createEvent' || body.action === 'addPlayer') form.reset();
    if (body.action === 'createPlayerTeam') {
      teamEditor.append(new Option('', result.id));
      teamEditor.value = result.id;
    }
    render(body.action === 'createEvent' ? 'bonus:' + result.id : undefined);
    if (body.action === 'setPhoto' || body.action === 'setTeamLogo') form.elements.namedItem('photo').value = '';
    feedback.textContent = success;
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    controls.forEach(control => { control.disabled = false; });
    }
}

function bind(form, action, success) {
  form.addEventListener('submit', event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    if ('id' in fields) fields.id = Number(fields.id);
    if ('points' in fields) fields.points = readPoints(fields.points);
    save(form, {action,...fields}, success);
  });
}

function bindPhoto(form, action, targetId, success) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const input = form.elements.namedItem('photo');
    const file = input.files[0];
    const feedback = form.querySelector('[role=status]');
    if (!file || !['image/jpeg','image/png'].includes(file.type)) {
      feedback.textContent = 'Scegli un file JPEG o PNG.';
      return;
    }
    const id = targetId();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      let photo = canvas.toDataURL(file.type, 0.88);
      if (photo.length > 349500) {
        const small = document.createElement('canvas');
        small.width = Math.max(1, Math.round(canvas.width * 0.65));
        small.height = Math.max(1, Math.round(canvas.height * 0.65));
        small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
        photo = small.toDataURL(file.type, 0.88);
      }
      await save(form, {action,id,photo}, success);
    } catch {
      feedback.textContent = 'Impossibile leggere la foto. Prova con un altro file.';
    } finally {
      button.disabled = false;
    }
  });
}

async function start() {
  const access = byId('access');
  state = await request();
  if (state.user) byId('account').replaceChildren(discordIdentity(state.user));
  if (!state.admin) {
    access.textContent = state.user ? 'Accesso riservato agli amministratori.' : 'Accedi con Discord per continuare. ';
    if (!state.user) {
      const link = document.createElement('a');
      link.href = '/api/auth';
      link.className = 'button discord';
      link.textContent = 'Accedi con Discord';
      access.append(link);
    }
    return;
  }
  render();
  access.hidden = true;
  byId('admin-link').hidden = false;
  byId('controls').hidden = false;
  bonusPlayer.addEventListener('change', showBonusAssignment);
  scoringField.addEventListener('change', showScoringRule);
  scoringForm.addEventListener('submit', event => {
    event.preventDefault();
    const rule = selectedRule();
    if (!rule) return;
    const fields = new FormData(scoringForm);
    const overrides = Object.fromEntries([...fields].filter(([key,value]) =>
      key.startsWith('override:') && value.trim() !== '').map(([key,value]) => [key.slice(9),readPoints(value)]));
    if (rule.kind === 'bonus') {
      save(scoringForm, {action:'editEvent',eventId:rule.id,name:fields.get('name'),description:fields.get('description'),
        points:readPoints(fields.get('points'))}, 'Evento aggiornato.');
      return;
    }
    save(scoringForm, {action:'setScoringRule',overrides,kind:rule.kind,id:rule.id,
      name:fields.get('name'),description:fields.get('description'),points:readPoints(fields.get('points')),enabled:fields.get('enabled') === 'yes'}, 'Regola aggiornata.');
  });
  assignForm.addEventListener('submit', event => {
    event.preventDefault();
    const rule = selectedRule();
    if (!rule || rule.enabled === false) return;
    const fields = new FormData(assignForm);
    const id = Number(fields.get('id'));
    const action = {legacy:'placement',top:'assignTop',bonus:'assignEvent'}[rule.kind];
    save(assignForm, {action,eventId:rule.id,id,placement:fields.get('placement'),
      assigned:fields.get('assigned') === 'yes'}, 'Assegnazione salvata.');
  });
  byId('remove-event').addEventListener('click', () => {
    const rule = selectedRule();
    if (!rule || !window.confirm('Eliminare «' + rule.name + '» e rimuoverne i punti dalla classifica?')) return;
    const body = rule.kind === 'bonus' ? {action:'removeEvent',eventId:rule.id} :
      {action:'deleteScoringRule',kind:rule.kind,id:rule.id};
    save(scoringForm, body, 'Evento eliminato.');
  });
  const createEvent = byId('event-form');
  const eventName = createEvent.elements.namedItem('name');
  for (const button of createEvent.querySelectorAll('.event-emoji-picker button')) {
    button.addEventListener('click', () => {
      const start = eventName.selectionStart;
      const end = eventName.selectionEnd;
      const emoji = button.textContent;
      if (eventName.value.length - (end - start) + emoji.length <= eventName.maxLength) {
        eventName.setRangeText(emoji, start, end, 'end');
      }
      eventName.focus();
    });
  }
  bind(createEvent, 'createEvent', 'Evento creato.');
  bindPhoto(photoForm, 'setPhoto', () => Number(photoPlayer.value), 'Foto salvata.');
  bindPhoto(teamLogoForm, 'setTeamLogo', () => teamEditor.value, 'Logo salvato.');
  teamEditor.addEventListener('change', showTeam);
  teamForm.addEventListener('submit', event => {
    event.preventDefault();
    const {teamId,name,link} = Object.fromEntries(new FormData(teamForm));
    save(teamForm, {action:teamId ? 'editPlayerTeam' : 'createPlayerTeam',id:teamId,name,link}, 'Team salvato.');
  });
  editPlayer.addEventListener('change', showPlayer);
  byId('remove-player').addEventListener('click', () => {
    const id = Number(editPlayer.value);
    const player = state.players[id - 1];
    if (!player || !window.confirm('Eliminare «' + player[0] + '»? Il suo posto si libererà in tutte le squadre.')) return;
    save(editPlayerForm, {action:'removePlayer',id}, 'Giocatore eliminato.');
  });
  bind(editPlayerForm, 'editPlayer', 'Giocatore aggiornato.');
  bind(byId('player-form'), 'addPlayer', 'Giocatore aggiunto alla rosa.');
}

start().catch(error => { byId('access').textContent = error.message; });
