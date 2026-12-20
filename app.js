import * as G from './game.js';

const KEY = 'goals_game_v1';
const ICONS = ['💪', '📚', '🏃', '💧', '🧘', '😴', '💻', '🥗'];
const BUILDINGS = { Tent: '⛺', Hut: '🛖', House: '🏠', Landmark: '🏰' };

const $ = (id) => document.getElementById(id);
let game;
let inShop = false;

/** Builds an element. Text is never parsed as HTML. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function button(label, onclick, props = {}) {
  return el('button', { type: 'button', textContent: label, onclick, ...props });
}

const save = () => localStorage.setItem(KEY, JSON.stringify(game));

function change(action) {
  action();
  save();
  render();
}

/** Shows a small form and resolves to its values, or null if cancelled. */
function ask(title, fields) {
  const dialog = $('dialog');
  $('dialog-title').textContent = title;
  $('dialog-fields').replaceChildren(...fields.map(([label, input]) => el('label', {}, label, input)));
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.onclose = () =>
      resolve(dialog.returnValue === 'ok' ? fields.map(([, input]) => input.value.trim()) : null);
  });
}

const textField = (value = '') => el('input', { value, required: true, maxLength: 40 });

async function addHabit() {
  const icon = el('select', {}, ...ICONS.map((i) => el('option', { textContent: i })));
  const result = await ask('New daily habit', [['Name', textField()], ['Icon', icon]]);
  if (result && result[0]) change(() => G.addHabit(game, result[0], result[1], new Date()));
}

async function addReward() {
  const cost = el('input', { type: 'number', min: '1', step: '1', required: true });
  const result = await ask('New reward', [['Name', textField()], ['Cost in coins', cost]]);
  if (result && result[0] && Number(result[1]) > 0) {
    change(() => game.rewards.push({ name: result[0], cost: Number(result[1]) }));
  }
}

async function editPenalty() {
  const result = await ask('Your penalty task', [['Task', textField(game.penaltyTask)]]);
  if (result && result[0]) change(() => (game.penaltyTask = result[0]));
}

function toggle(habit) {
  const now = new Date();
  if (!G.isDone(habit, now)) return change(() => G.check(game, habit, now));
  if (!G.uncheck(game, habit, now)) alert('Too late to undo: those coins are spent.');
  save();
  render();
}

function removeHabit(habit) {
  if (!confirm(`Remove ${habit.name}? Its building and streak are deleted for good.`)) return;
  change(() => game.habits.splice(game.habits.indexOf(habit), 1));
}

function building(habit) {
  const state = G.condition(habit);
  const tier = G.tier(habit);
  const label = state === 'sound' ? tier : state === 'cracked' ? '⚠️ Cracked' : 'Ruins';
  return el('div', { className: 'building' },
    el('span', { textContent: state === 'ruined' ? '🏚️' : BUILDINGS[tier] }),
    `${habit.icon} ${label}`);
}

function habitRow(habit) {
  const box = el('input', {
    type: 'checkbox',
    checked: G.isDone(habit, new Date()),
    onchange: () => toggle(habit),
    ariaLabel: `Done today: ${habit.name}`,
  });
  return el('div', { className: 'row' },
    el('span', { className: 'icon', textContent: habit.icon }),
    el('div', { className: 'grow' }, habit.name,
      el('small', { textContent: `🔥 ${habit.streak}  •  best ${habit.best}` })),
    button('✕', () => removeHabit(habit), { className: 'plain', ariaLabel: `Remove ${habit.name}` }),
    box);
}

function villageView() {
  const village = game.habits.length
    ? el('div', { className: 'village' }, ...game.habits.map(building))
    : el('div', { className: 'village', textContent: 'Your village is empty. Add a habit to pitch the first tent.' });
  const penalty = game.penaltyDue
    ? [el('div', { className: 'row penalty' },
        el('div', { className: 'grow' }, `Penalty: ${game.penaltyTask}`,
          el('small', { textContent: 'The shop stays locked until you do it.' })),
        button('Done', () => change(() => G.completePenalty(game))))]
    : [];
  return [...penalty, village, ...game.habits.map(habitRow)];
}

function shopView() {
  const rewards = game.rewards.map((reward) =>
    el('div', { className: 'row' },
      el('div', { className: 'grow' }, reward.name, el('small', { textContent: `🪙 ${reward.cost}` })),
      button('Claim', () => change(() => G.buy(game, reward)), { disabled: !G.canBuy(game, reward) })));
  // The penalty is fixed while owed, so it cannot be swapped for an easier one.
  const penalty = el('div', { className: 'row' },
    el('div', { className: 'grow' }, 'Penalty task', el('small', { textContent: game.penaltyTask })),
    button('Edit', editPenalty, { className: 'plain', disabled: game.penaltyDue }));
  const locked = game.penaltyDue ? [el('p', { textContent: '🔒 Locked until your penalty task is done.' })] : [];
  return [...locked, ...rewards, penalty, el('nav', {}, button('Add reward', addReward))];
}

function render() {
  $('stats').textContent = `Level ${G.level(game)}  •  🪙 ${game.coins}  •  ❄️ ${game.freezes}`;
  $('view').replaceChildren(...(inShop ? shopView() : villageView()));
  $('toggle-shop').textContent = inShop ? 'Village' : 'Shop';
  $('add').hidden = inShop;
}

/** Re-reads storage and counts missed days, since a new day may have started. */
function refresh() {
  const saved = localStorage.getItem(KEY);
  game = saved ? JSON.parse(saved) : G.freshGame(new Date());
  G.settle(game, new Date());
  save();
  render();
}

$('add').onclick = addHabit;
$('toggle-shop').onclick = () => {
  inShop = !inShop;
  render();
};
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !$('dialog').open) refresh();
});

try {
  refresh();
} catch (error) {
  // Leave the saved data untouched so it can be recovered.
  $('view').textContent = `Could not read your saved village. ${error}`;
  $('add').hidden = true;
  $('toggle-shop').hidden = true;
}

// Ask the browser not to clear the village when space runs low.
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
