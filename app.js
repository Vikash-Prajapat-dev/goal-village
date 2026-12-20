import * as art from './art.js';
import * as G from './game.js';
import * as C from './gcal.js';
import * as S from './sync.js';

const KEY = 'goals_game_v1';
const ICONS = ['💪', '📚', '🏃', '💧', '🧘', '😴', '💻', '🥗', '🚭', '📵'];
const TITLES = { village: 'Add habit', bosses: 'New boss', shop: 'Add reward' };
const KINDS = { build: 'Do it', count: 'Measure it', quit: 'Quit it' };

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

const iconButton = (label, name, onclick, props = {}) =>
  button(label, onclick, { className: 'plain', ariaLabel: name, ...props });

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
      const choice = select([['cloud', 'Use the cloud village'], ['device', "Keep this device's village"]]);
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
const numberField = (value, min = 1, max = 100000) =>
  el('input', { type: 'number', value: String(value), min: String(min), max: String(max), step: '1' });

function select(options, value) {
  const node = el('select', {}, ...options.map(([v, text]) => el('option', { value: v, textContent: text })));
  if (value !== undefined) node.value = value;
  return node;
}

const dateField = (value) => {
  const today = G.dayOf(new Date());
  return el('input', { type: 'date', min: today, value: value ?? G.addDays(today, 7), required: true });
};

/** The form for a new habit, or for editing one. */
async function habitForm(habit) {
  const kind = select(Object.entries(KINDS), habit?.kind ?? 'build');
  const name = textField(habit?.name);
  const icons = habit && !ICONS.includes(habit.icon) ? [habit.icon, ...ICONS] : ICONS;
  const icon = select(icons.map((i) => [i, i]), habit?.icon);
  const perWeek = select([7, 6, 5, 4, 3, 2, 1].map((n) => [String(n), n === 7 ? 'Every day' : `${n} days a week`]), String(habit?.perWeek ?? 7));
  const target = numberField(habit?.target ?? 8);
  const unit = el('input', { value: habit?.unit ?? '', maxLength: 16, placeholder: 'glasses, pages, minutes' });
  const result = ask(habit ? 'Edit habit' : 'New habit', [
    ['Type', kind], ['Name', name], ['Icon', icon], ['How often', perWeek], ['Daily target', target], ['Unit', unit],
  ]);
  const showRelevant = () => {
    perWeek.parentElement.hidden = kind.value === 'quit';
    target.parentElement.hidden = unit.parentElement.hidden = kind.value !== 'count';
  };
  kind.onchange = showRelevant;
  showRelevant();
  const values = await result;
  if (!values || !values[1]) return;
  const [type, title, picture, days, amount, measure] = values;
  const options = { kind: type, perWeek: Number(days), target: Number(amount), unit: measure };
  change(() => {
    if (habit) G.editHabit(game, habit, { ...options, name: title, icon: picture }, new Date());
    else G.addHabit(game, title, picture, new Date(), options);
  });
}

async function bossForm(boss) {
  const name = textField(boss?.name);
  const deadline = dateField(boss?.deadline);
  const tasks = el('textarea', { rows: 4, required: true, placeholder: 'One task on each line', value: boss?.tasks.map((t) => t.title).join('\n') ?? '' });
  const habit = select([['', 'None'], ...game.habits.map((h) => [h.id, `${h.icon} ${h.name}`])], boss?.habitId ?? '');
  const fields = boss?.won
    ? [['Name', name]]
    : [['Big goal', name], ['Deadline', deadline], ['Tasks', tasks], ['Habit that also attacks it', habit]];
  // An escaped boss keeps its old date until the rematch.
  if (boss?.escaped) deadline.min = '';
  if (!(await ask(boss ? 'Edit boss' : 'New boss', fields))) return;
  const titles = tasks.value.split('\n').map((l) => l.trim()).filter(Boolean);
  const title = name.value.trim();
  if (!title || (!boss?.won && (!deadline.value || !titles.length))) return;
  change(() => {
    if (boss) G.editBoss(game, boss, { name: title, deadline: deadline.value, titles, habitId: habit.value }, new Date());
    else G.addBoss(game, title, deadline.value, titles, habit.value, new Date());
  });
}

async function rematch(boss) {
  const result = await ask(`Rematch: ${boss.name}`, [['New deadline', dateField()]]);
  if (result && result[0]) change(() => G.rematch(game, boss, result[0]));
}

async function rewardForm(reward) {
  const name = textField(reward?.name);
  const cost = numberField(reward?.cost ?? 100);
  cost.required = true;
  const result = await ask(reward ? 'Edit reward' : 'New reward', [['Name', name], ['Cost in coins', cost]]);
  if (!result || !result[0] || !(Number(result[1]) > 0)) return;
  const values = { name: result[0], cost: Number(result[1]) };
  change(() => (reward ? Object.assign(reward, values) : game.rewards.push(values)));
}

async function editPenalty() {
  const result = await ask('Your penalty task', [['Task', textField(game.penaltyTask)]]);
  if (result && result[0]) change(() => (game.penaltyTask = result[0]));
}

let calendarStatus = '';
let calendarBusy = false;

async function updateCalendar() {
  if (calendarBusy) return;
  calendarBusy = true;
  calendarStatus = 'Updating…';
  render();
  try {
    const written = await C.updateCalendar(game, (id) => {
      if (game.calendarId !== id) change(() => (game.calendarId = id));
    });
    calendarStatus = `Calendar updated: ${written} events.`;
  } catch (error) {
    calendarStatus = `Not updated: ${error.message}`;
  }
  calendarBusy = false;
  if (!$('dialog').open) render();
}

function calendarCard() {
  if (!C.configured) return [];
  return [el('div', { className: 'card' },
    el('strong', { textContent: 'Google Calendar' }),
    el('small', { textContent: calendarStatus || 'Adds habit reminders and boss deadlines to a Goal Village calendar. Update it after you change them.' }),
    el('nav', {}, button(game.calendarId ? 'Update calendar' : 'Connect', updateCalendar, { disabled: calendarBusy })))];
}

async function remind(habit) {
  const time = el('input', { type: 'time', value: habit.remindAt ?? '20:00', required: true });
  const label = C.configured ? 'Time' : 'Time (opens Google Calendar)';
  const result = await ask(`Daily reminder: ${habit.name}`, [[label, time]]);
  if (!result || !result[0]) return;
  if (C.configured) {
    change(() => (habit.remindAt = result[0]));
    alert('Time saved. Tap Update calendar in the Shop tab to apply it.');
    return;
  }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  el('a', { href: G.reminderUrl(habit.name, result[0], new Date(), zone), target: '_blank', rel: 'noopener' }).click();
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
      if (!confirm('Replace your village with the backup?')) return;
      G.settle(loaded, new Date());
      change(() => (game = loaded));
    } catch (error) {
      alert(`Could not import: ${error.message}`);
    }
  };
  input.click();
}

const spent = () => alert('Too late to undo: those coins are spent.');

function toggle(habit) {
  const now = new Date();
  if (!G.isDone(habit, now)) return change(() => G.check(game, habit, now));
  let undone = false;
  change(() => (undone = G.uncheck(game, habit, now)));
  if (!undone) spent();
}

function count(habit, delta) {
  let allowed = true;
  change(() => (allowed = G.addCount(game, habit, delta, new Date())));
  if (!allowed) spent();
}

function slip(habit) {
  if (!confirm(`Record a slip on ${habit.name}? The streak resets and the building is damaged.`)) return;
  change(() => G.slip(game, habit, new Date()));
}

function remove(list, item, warning) {
  if (!confirm(`Remove ${item.name}? ${warning}`)) return;
  change(() => list.splice(list.indexOf(item), 1));
}

function drawing(svg, label) {
  const node = el('div', { className: 'building' });
  node.innerHTML = svg;
  node.append(label);
  return node;
}

function building(habit) {
  const state = G.condition(habit);
  const tier = G.tier(habit);
  const label = state === 'sound' ? tier : state === 'cracked' ? 'Cracked' : 'Ruins';
  return drawing(art.building(tier, state), `${habit.icon} ${label}`);
}

function habitRow(habit) {
  const now = new Date();
  const notes = [`🔥 ${habit.streak}`, `best ${habit.best}`];
  if (habit.perWeek < 7) notes.push(`${G.weekDone(habit, G.dayOf(now))}/${habit.perWeek} this week`);
  if (habit.kind === 'count') notes.push(`${G.countToday(habit, now)}/${habit.target} ${habit.unit}`);
  if (habit.kind === 'quit') notes.push(G.slipped(habit, now) ? 'slipped today' : 'tick if you stayed clean');

  const controls = habit.kind === 'count'
    ? [iconButton('−', `Take one from ${habit.name}`, () => count(habit, -1)),
       iconButton('+', `Add one to ${habit.name}`, () => count(habit, 1)),
       el('span', { textContent: G.isDone(habit, now) ? '✅' : '' })]
    : [...(habit.kind === 'quit'
         ? [button('Slipped', () => slip(habit), { className: 'plain', disabled: G.isDone(habit, now) || G.slipped(habit, now) })]
         : []),
       el('input', {
         type: 'checkbox',
         checked: G.isDone(habit, now),
         disabled: G.slipped(habit, now),
         onchange: () => toggle(habit),
         ariaLabel: `Done today: ${habit.name}`,
       })];

  return el('div', { className: 'row' },
    el('span', { className: 'icon', textContent: habit.icon }),
    el('div', { className: 'grow' }, habit.name, el('small', { textContent: notes.join('  •  ') })),
    ...controls);
}

/** Eight weeks of history, Monday at the top. */
function calendar(habit) {
  const today = G.dayOf(new Date());
  const grid = el('div', { className: 'calendar' });
  for (let d = G.addDays(G.weekStart(today), -49); d <= today; d = G.addDays(d, 1)) {
    const value = habit.log[d] ?? 0;
    const state = value === 1 ? 'full' : value > 0 ? 'part' : d < habit.created ? 'before' : '';
    grid.append(el('i', { className: state, title: d }));
  }
  return grid;
}

function statsView() {
  if (!game.habits.length) {
    return [el('p', { className: 'empty', textContent: 'Add a habit to start your history.' })];
  }
  const now = new Date();
  return game.habits.map((habit) => {
    const { kept, days } = G.consistency(habit, now);
    return el('div', { className: 'card' },
      el('div', { className: 'head' },
        el('span', { className: 'icon', textContent: habit.icon }),
        el('div', { className: 'grow' }, habit.name,
          el('small', { textContent: `${kept} of the last ${days} days  •  streak ${habit.streak}  •  best ${habit.best}` })),
        iconButton('🔔', `Reminder for ${habit.name}`, () => remind(habit)),
        iconButton('✎', `Edit ${habit.name}`, () => habitForm(habit)),
        iconButton('✕', `Remove ${habit.name}`, () => remove(game.habits, habit, 'Its building, streak and history are deleted for good.'))),
      calendar(habit));
  });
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
      iconButton('✎', `Edit ${boss.name}`, () => bossForm(boss)),
      iconButton('✕', `Remove ${boss.name}`, () => remove(game.bosses, boss, 'It is deleted for good.'))),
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
  const items = [...game.habits.map(building), ...game.bosses.filter((b) => b.won).map((b) => drawing(art.monument, b.name))];
  const village = items.length
    ? el('div', { className: 'village' }, ...items)
    : el('div', { className: 'village', textContent: 'Your village is empty. Add a habit to pitch the first tent.' });
  const attacking = game.bosses.filter(G.isActive).map((b) =>
    button(`🐉 ${b.name}  ❤️ ${G.hp(b)}  •  due ${b.deadline}`, () => show('bosses'), { className: 'alert' }));
  return [village, ...attacking, ...game.habits.map(habitRow)];
}

function bossView() {
  if (!game.bosses.length) {
    return [el('p', { className: 'empty', textContent: 'No bosses yet. Turn a big goal with a deadline into one.' })];
  }
  return [...game.bosses].sort((a, b) => a.won - b.won || a.deadline.localeCompare(b.deadline)).map(bossCard);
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

function shopView() {
  const rewards = game.rewards.map((reward) =>
    el('div', { className: 'row' },
      el('div', { className: 'grow' }, reward.name, el('small', { textContent: `🪙 ${reward.cost}` })),
      iconButton('✎', `Edit ${reward.name}`, () => rewardForm(reward)),
      iconButton('✕', `Remove ${reward.name}`, () => remove(game.rewards, reward, 'It leaves your shop.')),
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
  return [...locked, ...rewards, penalty, ...calendarCard(), ...syncCard(), backup];
}

const VIEWS = { village: villageView, bosses: bossView, stats: statsView, shop: shopView };

function render() {
  $('stats').textContent = `Level ${G.level(game)}  •  🪙 ${game.coins}  •  ❄️ ${game.freezes}`;
  $('view').replaceChildren(...penaltyRow(), ...VIEWS[tab]());
  $('add').hidden = !TITLES[tab];
  $('add').textContent = TITLES[tab] ?? '';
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

$('add').onclick = () => ({ village: habitForm, bosses: bossForm, shop: rewardForm })[tab]();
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
  C.preload();
} catch (error) {
  // Leave the saved data untouched so it can be recovered.
  $('view').textContent = `Could not read your saved village. ${error}`;
  $('add').hidden = true;
  $('tabs').hidden = true;
}

// Ask the browser not to clear the village when space runs low.
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
