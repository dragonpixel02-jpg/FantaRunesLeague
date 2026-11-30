const byId = id => document.getElementById(id);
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
      new Option(state.placementLabels[id] + ' · ' + (rule.overrides?.[id] ?? points) + ' pt', id)));
    placement.value = state.byEvent[rule.id]?.[bonusPlayer.value] ?? '';
  } else assigned.value = rule?.players?.includes(Number(bonusPlayer.value)) ? 'yes' : 'no';
}

function showScoringRule() {
  const rule = selectedRule();
  byId('event-edit-fields').hidden = !rule;
  assignForm.hidden = !rule || rule.enabled === false;
  if (!rule) return;
  scoringForm.elements.namedItem('name').value = rule.name;
  const points = scoringForm.elements.namedItem('points');
  const legacy = rule.kind === 'legacy';
  byId('scoring-points').hidden = legacy;
  points.required = !legacy;
  points.value = legacy ? '' : rule.points;
  byId('scoring-status').hidden = rule.kind === 'bonus';
  const overrides = byId('override-fields');
  byId('scoring-overrides').hidden = !legacy;
  overrides.replaceChildren(...(legacy ? state.scoringRules.tops.map(item => {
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

function render(selectedKey = scoringField.value) {
  const selectedBonusPlayer = bonusPlayer.value;
  const options = state.players.map(([name,nickname], index) =>
    new Option(nickname ? name + ' · ' + nickname : name, index + 1));
  bonusPlayer.replaceChildren(...options);
  if (selectedBonusPlayer) bonusPlayer.value = selectedBonusPlayer;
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
    render(body.action === 'createEvent' ? 'bonus:' + result.id : undefined);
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
    if ('points' in fields) fields.points = Number(fields.points);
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
  bonusPlayer.addEventListener('change', showBonusAssignment);
  scoringField.addEventListener('change', showScoringRule);
  scoringForm.addEventListener('submit', event => {
    event.preventDefault();
    const rule = selectedRule();
    if (!rule) return;
    const fields = new FormData(scoringForm);
    const overrides = Object.fromEntries([...fields].filter(([key,value]) =>
      key.startsWith('override:') && value !== '').map(([key,value]) => [key.slice(9),Number(value)]));
    if (rule.kind === 'bonus') {
      save(scoringForm, {action:'editEvent',eventId:rule.id,name:fields.get('name'),
        points:Number(fields.get('points'))}, 'Evento aggiornato.');
      return;
    }
    save(scoringForm, {action:'setScoringRule',overrides,kind:rule.kind,id:rule.id,
      name:fields.get('name'),points:Number(fields.get('points')),enabled:fields.get('enabled') === 'yes'}, 'Regola aggiornata.');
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
  bind(byId('event-form'), 'createEvent', 'Evento creato.');
  bind(byId('player-form'), 'addPlayer', 'Giocatore aggiunto alla rosa.');
}

start().catch(error => { byId('access').textContent = error.message; });
