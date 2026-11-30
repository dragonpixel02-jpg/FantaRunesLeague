const byId = id => document.getElementById(id);
const placementForm = byId('placement-form');
const eventField = placementForm.elements.namedItem('eventId');
const playerField = placementForm.elements.namedItem('id');
const placementField = placementForm.elements.namedItem('placement');
const forms = [...document.querySelectorAll('.admin-form')];
let state;

async function request(options) {
  const response = await fetch('/api/league', options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Operazione non riuscita.');
  return data;
}

function showPlacement() {
  placementField.value = state.byEvent[eventField.value]?.[playerField.value] ?? '';
}

function render(selectedEvent = eventField.value) {
  const selectedPlayer = playerField.value;
  eventField.replaceChildren(...state.events.map(({id,name}) => new Option(name,id)));
  playerField.replaceChildren(...state.players.map(([name,nickname], index) =>
    new Option(nickname ? name + ' · ' + nickname : name, index + 1)));
  if (state.events.some(event => event.id === selectedEvent)) eventField.value = selectedEvent;
  if (selectedPlayer) playerField.value = selectedPlayer;
  placementField.replaceChildren(new Option('Nessun piazzamento', ''),
    ...Object.entries(state.placementPoints).map(([key,points]) => new Option('Top ' + key.slice(3) + ' · ' + points + ' pt',key)));
  showPlacement();
}

function bind(form, action, success) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    if (action === 'placement') fields.id = Number(fields.id);
    const controls = forms.flatMap(item => [...item.elements]);
    controls.forEach(control => { control.disabled = true; });
    const feedback = form.querySelector('[role=status]');
    feedback.textContent = 'Salvataggio…';
    try {
      const result = await request({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields})});
      state = await request();
      if (action !== 'placement') form.reset();
      render(action === 'createEvent' ? result.id : undefined);
      feedback.textContent = success;
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      controls.forEach(control => { control.disabled = false; });
    }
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
  eventField.addEventListener('change', showPlacement);
  playerField.addEventListener('change', showPlacement);
  bind(placementForm, 'placement', 'Piazzamento salvato.');
  bind(byId('event-form'), 'createEvent', 'Evento creato.');
  bind(byId('player-form'), 'addPlayer', 'Giocatore aggiunto alla rosa.');
}

start().catch(error => { byId('access').textContent = error.message; });
