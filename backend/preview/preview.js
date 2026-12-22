const el = id => document.getElementById(id);
let token;
async function api(path, body) {
  const r = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {'Content-Type': 'application/json', ...(token && {Authorization: 'Bearer ' + token})},
    body: JSON.stringify(body)
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
}
function render(match, deliveries) {
  const card = match.cards[match.innings - 1];
  el('round').textContent = 'DEMO   /   ROUND ' + match.roundId + '   /   INNINGS ' + match.innings;
  el('team').textContent = card.team;
  el('score').textContent = card.runs + '/' + card.wickets;
  el('overs').textContent = card.overs + ' of ' + match.maxOvers + ' overs';
  const chase = match.target ? ' · Need ' + match.needed + ' from ' + match.ballsLeft
    : ' · vs ' + match.cards[1].team;
  el('context').textContent = match.result || 'Run rate ' + card.runRate.toFixed(2) + chase;
  el('sequence').textContent = 'SEQ ' + match.seq;
  const balls = deliveries.filter(b => b.roundId === match.roundId && b.innings === match.innings && b.seq <= match.seq);
  el('balls').replaceChildren(...balls.map(b => {
    const chip = document.createElement('span');
    chip.textContent = b.outcome;
    chip.className = b.isWicket ? 'out' : b.runs >= 4 ? 'hit' : '';
    return chip;
  }));
  if (!balls.length) el('balls').textContent = 'Waiting for a ball…';
  el('players').replaceChildren();
  card.players.forEach((p, i) => {
    if (!p.out && i !== card.striker && i !== card.partner) return;
    const row = el('players').insertRow();
    row.insertCell().textContent = p.name + (p.out ? ' (out)' : i === card.striker ? ' *' : '');
    row.insertCell().textContent = p.runs;
    row.insertCell().textContent = p.balls;
  });
}
let last = -1;
async function refresh() {
  try {
    const match = (await api('matches')).matches[0];
    if (last !== match.seq) {
      const {balls} = await api('matches/demo/balls?since=' + Math.max(0, match.seq - 6));
      render(match, balls);
      last = match.seq;
    }
    el('status').textContent = '● Connected';
  } catch {
    el('status').textContent = 'Reconnecting…';
  }
  setTimeout(refresh, 1000);
}
el('auth').onsubmit = async event => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(el('auth')));
  const action = event.submitter.value;
  if (action === 'login') delete form.name;
  try {
    const session = await api('auth/' + action, form);
    token = session.token;
    el('message').textContent = 'Signed in as ' + session.user.name + ' (' + session.user.role + ')';
    el('auth').reset();
    el('auth').hidden = true;
    el('logout').hidden = false;
    el('simulate').hidden = session.user.role !== 'admin';
  } catch (error) {
    el('message').textContent = error.message;
  }
};
el('logout').onclick = () => {
  token = undefined;
  el('auth').hidden = false;
  el('simulate').hidden = el('logout').hidden = true;
  el('message').textContent = 'Logged out';
};
el('simulate').onclick = async () => {
  try {
    const ball = await api('matches/demo/simulate', {});
    el('message').textContent = 'Added delivery ' + ball.seq;
  } catch (error) {
    el('message').textContent = error.message;
  }
};
refresh();
