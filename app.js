import * as G from './game.js';
import * as S from './sync.js';

const KEY = 'goals_game_v1';
const ICONS = ['💪', '📚', '🏃', '💧', '🧘', '😴', '💻', '🥗'];
const BUILDINGS = { Tent: '⛺', Hut: '🛖', House: '🏠', Landmark: '🏰' };
const TITLES = { village: 'Add habit', bosses: 'New boss', shop: 'Add reward' };

const $ = (id) => document.getElementById(id);
let game;
let tab = 'village';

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
  S.markChanged();
  render();
  scheduleSync();
}

let syncStatus = '';
let syncing = false;
let syncAgain = false;
let syncTimer;

function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, 1500);
}

const isEmpty = (g) => !g.habits.length && !g.bosses.length && g.coins === 0 && g.xp === 0;

/** Replaces this device's village with the cloud copy, keeping the old one aside. */
function adopt(remote) {
  const loaded = G.parseBackup(JSON.stringify(remote.data));
  localStorage.setItem(`${KEY}_before_sync`, JSON.stringify(game));
  G.settle(loaded, new Date());
  game = loaded;
  save();
  S.setMeta({ version: remote.version, changes: 0 });
}

async function upload(version) {
  const sent = S.meta().changes;
  const next = await S.push(game, version);
  // Another device saved first: look at its copy before trying again.
  if (next === null) syncAgain = true;
  else if (S.session()) S.setMeta({ version: next, changes: S.meta().changes - sent });
}

async function sync() {
  if (!S.configured || !S.session()) return;
  if (syncing) {
    syncAgain = true;
    return;
  }
  syncing = true;
  try {
    const remote = await S.pull();
    // Never swap the village underneath an open form.
    if ($('dialog').open) return;
    const { version, changes } = S.meta();
    if (!remote) await upload(null);
    else if (remote.version === version) {
      if (changes) await upload(version);
    } else if (isEmpty(game) || (version !== null && !changes)) adopt(remote);
    else {
      const choice = el('select', {},
        el('option', { value: 'cloud', textContent: 'Use the cloud village' }),
        el('option', { value: 'device', textContent: "Keep this device's village" }));
      const result = await ask('The two villages differ', [['The other one is replaced', choice]]);
      if (!result) {
        syncStatus = 'Sync paused until you choose a village.';
        return;
      }
      if (result[0] === 'cloud') adopt(remote);
      else await upload(remote.version);
    }
    syncStatus = 'Synced';
  } catch (error) {
    syncStatus = `Not synced: ${error.message}`;
  } finally {
    syncing = false;
    if (!$('dialog').open) render();
    if (syncAgain) {
      syncAgain = false;
      scheduleSync();
    }
  }
}

async function signIn() {
  const email = el('input', { type: 'email', required: true, autocomplete: 'username' });
  const password = el('input', { type: 'password', required: true, autocomplete: 'current-password' });
  const result = await ask('Sign in to sync', [['Email', email], ['Password', password]]);
  if (!result) return;
  try {
    await S.signIn(result[0], password.value);
    render();
    await sync();
  } catch (error) {
    alert(`Could not sign in: ${error.message}`);
  }
}

function signOut() {
  S.signOut();
  syncStatus = '';
  render();
}

function syncCard() {
  if (!S.configured) return [];
  const user = S.session();
  const buttons = user
    ? [button('Sync now', sync, { className: 'plain' }), button('Sign out', signOut, { className: 'plain' })]
    : [button('Sign in', signIn)];
  return [el('div', { className: 'card' },
    el('strong', { textContent: 'Sync' }),
    el('small', { textContent: user ? `${user.email}. ${syncStatus}` : 'Sign in to share one village across devices.' }),
    el('nav', {}, ...buttons))];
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
const dateField = () => {
  const today = G.dayOf(new Date());
  return el('input', { type: 'date', min: today, value: G.addDays(today, 7), required: true });
};

async function addHabit() {
  const icon = el('select', {}, ...ICONS.map((i) => el('option', { textContent: i })));
  const result = await ask('New daily habit', [['Name', textField()], ['Icon', icon]]);
  if (result && result[0]) change(() => G.addHabit(game, result[0], result[1], new Date()));
}

async function addBoss() {
  const tasks = el('textarea', { rows: 4, required: true, placeholder: 'One task on each line' });
  const habit = el('select', {}, el('option', { value: '', textContent: 'None' }),
    ...game.habits.map((h) => el('option', { value: h.id, textContent: `${h.icon} ${h.name}` })));
  const result = await ask('New boss', [
    ['Big goal', textField()],
    ['Deadline', dateField()],
    ['Tasks', tasks],
    ['Habit that also attacks it', habit],
  ]);
  if (!result) return;
  const [name, deadline, lines, habitId] = result;
  const titles = lines.split('\n').map((l) => l.trim()).filter(Boolean);
  if (name && deadline && titles.length) {
    change(() => G.addBoss(game, name, deadline, titles, habitId, new Date()));
  }
}

async function rematch(boss) {
  const result = await ask(`Rematch: ${boss.name}`, [['New deadline', dateField()]]);
  if (result && result[0]) change(() => G.rematch(game, boss, result[0]));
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

function exportBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(game, null, 2)], { type: 'application/json' }));
  el('a', { href: url, download: `goal-village-${G.dayOf(new Date())}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importBackup() {
  const input = el('input', { type: 'file', accept: '.json,application/json' });
  input.onchange = async () => {
    try {
      const loaded = G.parseBackup(await input.files[0].text());
      if (!confirm('Replace the village on this device with the backup?')) return;
      G.settle(loaded, new Date());
      change(() => (game = loaded));
    } catch (error) {
      alert(`Could not import: ${error.message}`);
    }
  };
  input.click();
}

function toggle(habit) {
  const now = new Date();
  if (!G.isDone(habit, now)) return change(() => G.check(game, habit, now));
  let undone = false;
  change(() => (undone = G.uncheck(game, habit, now)));
  if (!undone) alert('Too late to undo: those coins are spent.');
}

function removeHabit(habit) {
  if (!confirm(`Remove ${habit.name}? Its building and streak are deleted for good.`)) return;
  change(() => game.habits.splice(game.habits.indexOf(habit), 1));
}

function removeBoss(boss) {
  if (!confirm(`Remove ${boss.name}? It is deleted for good.`)) return;
  change(() => game.bosses.splice(game.bosses.indexOf(boss), 1));
}

const removeButton = (name, onclick) => button('✕', onclick, { className: 'plain', ariaLabel: `Remove ${name}` });

function building(habit) {
  const state = G.condition(habit);
  const tier = G.tier(habit);
  const label = state === 'sound' ? tier : state === 'cracked' ? '⚠️ Cracked' : 'Ruins';
  return el('div', { className: 'building' },
    el('span', { textContent: state === 'ruined' ? '🏚️' : BUILDINGS[tier] }),
    `${habit.icon} ${label}`);
}

function trophy(boss) {
  return el('div', { className: 'building' }, el('span', { textContent: '🏆' }), boss.name);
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
    removeButton(habit.name, () => removeHabit(habit)),
    box);
}

function bossCard(boss) {
  const status = boss.won
    ? '🏆 Defeated'
    : boss.escaped
      ? '💥 Deadline passed. It damaged your village.'
      : `❤️ ${G.hp(boss)} / ${G.maxHp(boss)}  •  due ${boss.deadline}`;
  const tasks = boss.tasks.map((task) =>
    el('label', { className: 'task' },
      el('input', {
        type: 'checkbox',
        checked: task.done,
        disabled: !G.isActive(boss),
        onchange: () => change(() => G.toggleTask(game, boss, task, new Date())),
      }),
      task.title));
  return el('div', { className: 'card' },
    el('div', { className: 'head' },
      el('span', { className: 'icon', textContent: boss.won ? '💀' : '🐉' }),
      el('div', { className: 'grow' }, boss.name, el('small', { textContent: status })),
      removeButton(boss.name, () => removeBoss(boss))),
    el('progress', { max: G.maxHp(boss), value: G.hp(boss) }),
    ...tasks,
    ...(boss.escaped ? [button('Rematch', () => rematch(boss))] : []));
}

function penaltyRow() {
  if (!game.penaltyDue) return [];
  return [el('div', { className: 'row penalty' },
    el('div', { className: 'grow' }, `Penalty: ${game.penaltyTask}`,
      el('small', { textContent: 'The shop stays locked until you do it.' })),
    button('Done', () => change(() => G.completePenalty(game))))];
}

function villageView() {
  const items = [...game.habits.map(building), ...game.bosses.filter((b) => b.won).map(trophy)];
  const village = items.length
    ? el('div', { className: 'village' }, ...items)
    : el('div', { className: 'village', textContent: 'Your village is empty. Add a habit to pitch the first tent.' });
  const attacking = game.bosses.filter(G.isActive).map((b) =>
    el('button', {
      type: 'button',
      className: 'alert',
      textContent: `🐉 ${b.name}  ❤️ ${G.hp(b)}  •  due ${b.deadline}`,
      onclick: () => show('bosses'),
    }));
  return [village, ...attacking, ...game.habits.map(habitRow)];
}

function bossView() {
  if (!game.bosses.length) {
    return [el('p', { className: 'empty', textContent: 'No bosses yet. Turn a big goal with a deadline into one.' })];
  }
  return [...game.bosses].sort((a, b) => a.won - b.won || a.deadline.localeCompare(b.deadline)).map(bossCard);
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
  const backup = el('div', { className: 'card' },
    el('strong', { textContent: 'Backup' }),
    el('small', { textContent: 'Save your village to a file, or load it on another device.' }),
    el('nav', {},
      button('Export', exportBackup, { className: 'plain' }),
      button('Import', importBackup, { className: 'plain' })));
  const locked = game.penaltyDue ? [el('p', { textContent: '🔒 Locked until your penalty task is done.' })] : [];
  return [...locked, ...rewards, penalty, ...syncCard(), backup];
}

function render() {
  $('stats').textContent = `Level ${G.level(game)}  •  🪙 ${game.coins}  •  ❄️ ${game.freezes}`;
  const view = tab === 'shop' ? shopView() : tab === 'bosses' ? bossView() : villageView();
  $('view').replaceChildren(...penaltyRow(), ...view);
  $('add').textContent = TITLES[tab];
  for (const b of $('tabs').children) b.ariaPressed = String(b.dataset.tab === tab);
}

function show(next) {
  tab = next;
  render();
}

/** Re-reads storage and counts missed days, since a new day may have started. */
function refresh() {
  const saved = localStorage.getItem(KEY);
  game = saved ? G.upgrade(JSON.parse(saved)) : G.freshGame(new Date());
  G.settle(game, new Date());
  save();
  render();
}

$('add').onclick = () => ({ village: addHabit, bosses: addBoss, shop: addReward })[tab]();
for (const b of $('tabs').children) b.onclick = () => show(b.dataset.tab);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !$('dialog').open) {
    refresh();
    sync();
  }
});
window.addEventListener('online', sync);

try {
  refresh();
  sync();
} catch (error) {
  // Leave the saved data untouched so it can be recovered.
  $('view').textContent = `Could not read your saved village. ${error}`;
  $('add').hidden = true;
  $('tabs').hidden = true;
}

// Ask the browser not to clear the village when space runs low.
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
