const byId = id => document.getElementById(id);
const placementForm = byId('placement-form');
const eventField = placementForm.elements.namedItem('eventId');
const playerField = placementForm.elements.namedItem('id');
const placementField = placementForm.elements.namedItem('placement');
const forms = [...document.querySelectorAll('.admin-form')];
const editForm = byId('bonus-edit');
const assignForm = byId('bonus-assign');
const bonusEvent = editForm.elements.namedItem('eventId');
const bonusPlayer = assignForm.elements.namedItem('id');
const scoringForm = byId('scoring-form');
const scoringField = scoringForm.elements.namedItem('rule');
let state;

function showScoringRule() {
  const rule = scoringRules().find(item => item.key === scoringField.value);
  if (!rule) return;
  scoringForm.elements.namedItem('name').value = rule.name;
  const points = scoringForm.elements.namedItem('points');
  const top = rule.kind === 'top';
  byId('scoring-points').hidden = !top;
  points.required = top;
  points.value = top ? rule.points : '';
  const overrides = byId('override-fields');
  byId('scoring-overrides').hidden = top;
  overrides.replaceChildren(...(top ? [] : state.scoringRules.tops.map(item => {
    const label = document.createElement('label');
    label.textContent = item.name;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.max = '10000';
    input.name = 'override:' + item.id;
    input.placeholder = String(item.points);
    input.value = rule.overrides?.[item.id] ?? '';
    label.append(input);
    return label;
  })));
  scoringForm.elements.namedItem('enabled').value = rule.enabled ? 'yes' : 'no';
}

function scoringRules() {
  return Object.entries(state.scoringRules).flatMap(([group, entries]) => entries.map(rule => {
    const kind = group === 'tops' ? 'top' : 'legacy';
    return {...rule,kind,key:kind + ':' + rule.id};
  }));
}

function showBonusAssignment() {
  const bonus = state.bonuses.find(item => item.id === bonusEvent.value);
  assignForm.elements.namedItem('assigned').value = bonus?.players.includes(Number(bonusPlayer.value)) ? 'yes' : 'no';
}

function showBonus() {
  const bonus = state.bonuses.find(item => item.id === bonusEvent.value);
  if (!bonus) return;
  editForm.elements.namedItem('name').value = bonus.name;
  editForm.elements.namedItem('points').value = bonus.points;
  showBonusAssignment();
}

async function request(options) {
  const response = await fetch('/api/league', options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Operazione non riuscita.');
  return data;
}

function showPlacement() {
  placementField.value = state.byEvent[eventField.value]?.[playerField.value] ?? '';
}

function render(selectedBonus = bonusEvent.value) {
  const selectedEvent = eventField.value;
  const selectedRule = scoringField.value;
  const selectedBonusPlayer = bonusPlayer.value;
  const selectedPlayer = playerField.value;
  eventField.replaceChildren(...state.events.map(({id,name}) => new Option(name,id)));
  playerField.replaceChildren(...state.players.map(([name,nickname], index) =>
    new Option(nickname ? name + ' · ' + nickname : name, index + 1)));
  if (state.events.some(event => event.id === selectedEvent)) eventField.value = selectedEvent;
  if (selectedPlayer) playerField.value = selectedPlayer;
  placementField.replaceChildren(new Option('Nessun piazzamento', ''),
    ...Object.entries(state.placementPoints).map(([key,points]) => new Option(state.placementLabels[key] + ' · ' + (state.scoringRules.legacy.find(event => event.id === eventField.value)?.overrides?.[key] ?? points) + ' pt',key)));
  showPlacement();
  const options = state.players.map(([name,nickname], index) =>
    new Option(nickname ? name + ' · ' + nickname : name, index + 1));
  bonusPlayer.replaceChildren(...options);
  if (selectedBonusPlayer) bonusPlayer.value = selectedBonusPlayer;
  bonusEvent.replaceChildren(...state.bonuses.map(({id,name,points}) => new Option(name + ' · ' + points + ' pt', id)));
  if (state.bonuses.some(bonus => bonus.id === selectedBonus)) bonusEvent.value = selectedBonus;
  byId('bonus-controls').hidden = !state.bonuses.length;
  byId('no-bonuses').hidden = Boolean(state.bonuses.length);
  showBonus();
  const rules = scoringRules();
  scoringField.replaceChildren(...rules.map(rule => new Option(
    rule.name + (rule.enabled ? '' : ' (disattivato)'), rule.key)));
  if (rules.some(rule => rule.key === selectedRule)) scoringField.value = selectedRule;
  showScoringRule();
  placementForm.querySelector('button').disabled = !state.events.length;
}

async function save(form, body, success) {
  const controls = forms.flatMap(item => [...item.elements]);
  controls.forEach(control => { control.disabled = true; });
  const feedback = body.action === 'removeEvent' ? byId('bonus-feedback') : form.querySelector('[role=status]');
  feedback.textContent = 'Salvataggio…';
  try {
    const result = await request({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    state = await request();
    if (body.action === 'createEvent' || body.action === 'addPlayer') form.reset();
    render(body.action === 'createEvent' ? result.id : undefined);
    feedback.textContent = success;
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    controls.forEach(control => { control.disabled = false; });
    placementForm.querySelector('button').disabled = !state.events.length;
  }
}

function bind(form, action, success) {
  form.addEventListener('submit', event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    if ('id' in fields) fields.id = Number(fields.id);
    if ('points' in fields) fields.points = Number(fields.points);
    if (action === 'assignEvent') {
      fields.eventId = bonusEvent.value;
      fields.assigned = fields.assigned === 'yes';
    }
    save(form, {action,...fields}, success);
  });
}

async function start() {
  const access = byId('access');
  state = await request();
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
  eventField.addEventListener('change', () => render());
  playerField.addEventListener('change', showPlacement);
  bind(placementForm, 'placement', 'Piazzamento salvato.');
  bonusEvent.addEventListener('change', showBonus);
  bonusPlayer.addEventListener('change', showBonusAssignment);
  scoringField.addEventListener('change', showScoringRule);
  scoringForm.addEventListener('submit', event => {
    event.preventDefault();
    const rule = scoringRules().find(item => item.key === scoringField.value);
    const fields = new FormData(scoringForm);
    const overrides = Object.fromEntries([...fields].filter(([key,value]) =>
      key.startsWith('override:') && value !== '').map(([key,value]) => [key.slice(9),Number(value)]));
    save(scoringForm, {action:'setScoringRule',overrides,kind:rule.kind,id:rule.id,
      name:fields.get('name'),points:Number(fields.get('points')),enabled:fields.get('enabled') === 'yes'}, 'Regola aggiornata.');
  });
  bind(editForm, 'editEvent', 'Evento aggiornato.');
  bind(assignForm, 'assignEvent', 'Assegnazione salvata.');
  byId('remove-event').addEventListener('click', () => {
    if (!window.confirm('Rimuovere l’evento e i relativi punti da tutti i giocatori?')) return;
    save(editForm, {action:'removeEvent',eventId:bonusEvent.value}, 'Evento rimosso.');
  });
  bind(byId('event-form'), 'createEvent', 'Evento creato.');
  bind(byId('player-form'), 'addPlayer', 'Giocatore aggiunto alla rosa.');
}

start().catch(error => { byId('access').textContent = error.message; });
