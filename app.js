import * as art from './art.js';
import * as G from './game.js';
import * as C from './gcal.js';
import * as P from './plan.js';
import * as S from './sync.js';

const KEY = 'goals_game_v1';
const ICONS = ['💪', '📚', '🏃', '💧', '🧘', '😴', '💻', '🥗', '🚭', '📵'];
const TITLES = { village: 'Add habit', bosses: 'New goal', shop: 'Add reward' };
const KINDS = { build: 'Do it', count: 'Measure it', quit: 'Quit it' };
const DIFFICULTY = { normal: 'Normal (10 coins)', hard: 'Hard (15 coins)', max: 'Very hard (20 coins)' };
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// Enough to add a festival after the fact.
const LATE_DAYS = 14;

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

const wonIds = () => new Set(game.bosses.filter((b) => b.won).map((b) => b.id));

function change(action) {
  const current = game;
  const won = wonIds();
  action();
  save();
  S.markChanged();
  render();
  scheduleSync();
  // An imported village brings old wins with it, so only wins in this one count.
  const fresh = game === current && game.bosses.find((b) => b.won && !won.has(b.id));
  if (fresh) setTimeout(() => !$('dialog').open && keepUp(fresh.id), 400);
}

/** After a win, offers a habit so the progress is not lost again. */
function keepUp(bossId) {
  const boss = game.bosses.find((b) => b.id === bossId);
  if (!boss) return;
  const area = game.goals.find((g) => g.id === boss.goalId)?.area;
  habitForm(undefined, { bossId, area, name: boss.name, title: `🏆 ${boss.name} won! Keep it up with a habit?` });
}

let syncStatus = '';
let syncing = false;
let syncAgain = false;
let syncTimer;

function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, 1500);
}

const isEmpty = (g) => !g.habits.length && !g.goals.length &&!g.bosses.length && g.coins === 0 && g.xp === 0;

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
  $('dialog-fields').replaceChildren(...fields.map(([label, input]) =>
    // A group of boxes is not one label, or tapping any text would tick the first box.
    el(input.tagName === 'DIV' ? 'div' : 'label', {}, label, input)));
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.onclose = () =>
      resolve(dialog.returnValue === 'ok' ? fields.map(([, input]) => input.value?.trim?.() ?? '') : null);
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
async function habitForm(habit, suggestion) {
  const kind = select(Object.entries(KINDS), habit?.kind ?? 'build');
  const name = textField(habit?.name ?? suggestion?.name);
  const icons = habit && !ICONS.includes(habit.icon) ? [habit.icon, ...ICONS] : ICONS;
  const icon = select(icons.map((i) => [i, `${i} ${art.buildingName(i)}`]), habit?.icon);
  const area = select(Object.entries(G.AREAS), habit?.area ?? suggestion?.area ?? G.areaFor(icon.value));
  // The area follows the icon unless it is already set, or chosen by hand.
  let areaChosen = Boolean(habit || suggestion?.area);
  area.onchange = () => (areaChosen = true);
  icon.onchange = () => {
    if (!areaChosen) area.value = G.areaFor(icon.value);
  };
  const perWeek = select([7, 6, 5, 4, 3, 2, 1].map((n) => [String(n), n === 7 ? 'Every day' : `${n} days a week`]), String(habit?.perWeek ?? 7));
  const target = numberField(habit?.target ?? 8);
  const unit = el('input', { value: habit?.unit ?? '', maxLength: 16, placeholder: 'glasses, pages, minutes' });
  const minimum = el('input', { value: habit?.minimum ?? '', maxLength: 40, placeholder: '2 pages' });
  const difficulty = select(Object.entries(DIFFICULTY), habit?.difficulty ?? 'normal');
  const time = el('input', { type: 'time', value: habit?.remindAt ?? '' });
  const cue = el('input', { value: habit?.cue ?? '', maxLength: 40, placeholder: 'After breakfast, at my desk' });
  const offBoxes = [1, 2, 3, 4, 5, 6, 0].map((day) =>
    [day, el('input', { type: 'checkbox', checked: habit?.offDays.includes(day) ?? false })]);
  const offDays = el('div', {}, ...offBoxes.map(([day, box]) => el('label', { className: 'day' }, box, DAY_NAMES[day].slice(0, 3))));
  const result = ask(suggestion?.title ?? (habit ? 'Edit habit' : 'New habit'), [
    ['Type', kind], ['Name', name], ['Icon and building', icon], ['How often', perWeek], ['Daily target', target], ['Unit', unit],
    ['Area', area], ['Weekly days off (no penalty)', offDays], ['Minimum version for a bad day', minimum], ['Difficulty', difficulty],
    ['Time (optional)', time], ['When or where (optional)', cue],
  ]);
  const showRelevant = () => {
    perWeek.parentElement.hidden = kind.value === 'quit';
    target.parentElement.hidden = unit.parentElement.hidden = kind.value !== 'count';
    minimum.parentElement.hidden = kind.value !== 'build';
  };
  kind.onchange = showRelevant;
  showRelevant();
  const values = await result;
  if (!values || !values[1]) return;
  const [type, title, picture, days, amount, measure] = values;
  const options = {
    kind: type,
    perWeek: Number(days),
    target: Number(amount),
    unit: measure,
    offDays: offBoxes.filter(([, box]) => box.checked).map(([day]) => day),
    minimum: minimum.value.trim(),
    difficulty: difficulty.value,
    remindAt: time.value || undefined,
    cue: cue.value.trim(),
    area: area.value,
  };
  change(() => {
    if (habit) G.editHabit(game, habit, { ...options, name: title, icon: picture }, new Date());
    else {
      G.addHabit(game, title, picture, new Date(), options);
      const boss = game.bosses.find((b) => b.id === suggestion?.bossId);
      if (boss) boss.kept = true;
    }
  });
}

async function goalForm(goal) {
  if (!goal && game.goals.length >= P.MAX_GOALS) {
    alert(`${P.MAX_GOALS} year goals is the limit. Remove one to add another.`);
    return;
  }
  const name = textField(goal?.name);
  const main = el('input', { type: 'checkbox', checked: goal?.main ?? false });
  const why = el('input', { value: goal?.why ?? '', maxLength: 120, placeholder: 'So that I can…' });
  const target = el('input', { value: goal?.quarter?.target ?? '', maxLength: 80, placeholder: 'Finish 3 modules' });
  const area = select(Object.entries(G.AREAS), goal?.area ?? 'career');
  const fields = [['Goal for the year', name], ['Area', area], ['Why it matters to you', why], ['Target for the next 12 weeks', target], ['Main focus (pick 1 or 2)', main]];
  if (!(await ask(goal ? 'Edit goal' : 'New year goal', fields))) return;
  const title = name.value.trim();
  if (!title) return;
  change(() => {
    const saved = goal ?? P.addGoal(game, title, main.checked, new Date());
    Object.assign(saved, { name: title, main: main.checked, why: why.value.trim(), area: area.value });
    P.setTarget(saved, target.value.trim(), new Date());
  });
}

function removeGoal(goal) {
  if (!confirm(`Remove ${goal.name}? Its planned actions go. Its milestones are kept as separate bosses.`)) return;
  change(() => P.removeGoal(game, goal));
}

/** The weekly ritual: choose this week's actions for each goal. */
async function planForm() {
  const week = P.planningWeek(new Date(), game.plans);
  const current = game.plans[week];
  const before = game.plans[G.addDays(week, -7)] ?? [];
  // A new plan starts with what was left over.
  const start = current ?? before.filter((i) => !P.isItemDone(game, i));
  const chosen = new Set(start.map(P.itemKey));
  const fields = [];
  const readers = [];
  for (const goal of game.goals) {
    const milestones = game.bosses.filter((b) => b.goalId === goal.id && G.isActive(b));
    const boxes = [];
    for (const boss of milestones) {
      for (const task of boss.tasks.filter((t) => !t.done)) {
        const entry = { goalId: goal.id, bossId: boss.id, title: task.title };
        const box = el('input', { type: 'checkbox', checked: chosen.has(P.itemKey(entry)) });
        boxes.push({ entry, box });
      }
    }
    const offered = new Set(boxes.map((b) => P.itemKey(b.entry)));
    const own = start.filter((i) => i.goalId === goal.id && !i.done && !offered.has(P.itemKey(i)) && !i.bossId);
    const text = el('textarea', {
      rows: 3,
      placeholder: 'One action per line. Add a time in front if you like: 7:00 Write',
      value: own.map((i) => (i.time ? `${i.time} ${i.title}` : i.title)).join('\n'),
    });
    fields.push([`${goal.main ? '⭐ ' : ''}${goal.name}${goal.why ? ` (why: ${goal.why})` : ''}`, text], ...boxes.map((b) => [`${b.entry.title} (milestone)`, b.box]));
    readers.push(() => [
      ...text.value.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => ({ goalId: goal.id, ...P.parseAction(line) })),
      ...boxes.filter((b) => b.box.checked).map((b) => b.entry),
    ]);
  }
  const review = before.length ? ` • last week ${before.filter((i) => P.isItemDone(game, i)).length}/${before.length} done` : '';
  if (!(await ask(`Week of ${week}${review}`, fields))) return;
  change(() => P.savePlan(game, week, readers.flatMap((read) => read())));
}

function toggleItem(item) {
  let allowed = true;
  change(() => (allowed = P.toggleItem(game, item, new Date())));
  if (!allowed) alert('This can no longer be undone.');
}

function goalWork() {
  if (!game.goals.length) return [];
  const now = new Date();
  const week = P.planningWeek(now, game.plans);
  const planned = Boolean(game.plans[week]);
  const next = planned && week > G.dayOf(now);
  const nothing = next
    ? `Next week is planned: ${game.plans[week].length} actions, starting Monday.`
    : 'No open actions for this week.';
  const rows = P.todayItems(game, now).map((item) => {
    const done = P.isItemDone(game, item);
    const top = P.isTop(game, item, now);
    const notes = [top ? `Top action +${P.TOP_BONUS}` : '', item.time, game.goals.find((g) => g.id === item.goalId)?.name];
    return el('div', { className: top ? 'row top' : 'row' },
      el('input', { type: 'checkbox', checked: done, onchange: () => toggleItem(item), ariaLabel: `Done: ${item.title}` }),
      el('div', { className: 'grow' }, item.title, el('small', { textContent: notes.filter(Boolean).join('  •  ') })),
      ...(done
        ? []
        : [iconButton(top ? '★' : '☆', `Top action today: ${item.title}`, () => change(() => P.setTop(game, item, new Date()))),
           ...(G.weekday(G.dayOf(now)) === 0
             ? []
             : [iconButton('→', `Move ${item.title} to tomorrow`, () => change(() => P.moveToTomorrow(game, item, new Date())))])]));
  });
  return [
    el('h3', { textContent: "Today's goal work" }),
    ...(P.reviewDue(game, now) ? [button('📝 Do your weekly review', reviewForm, { className: 'alert' })] : []),
    ...rows,
    ...(rows.length ? [] : [el('p', { className: 'empty', textContent: nothing })]),
    el('nav', {},
      button(planned ? 'Edit week plan' : 'Plan your week', planForm, { className: planned ? 'plain' : '' }),
      button('Weekly review', reviewForm, { className: 'plain' })),
    ...(game.habits.length ? [el('h3', { textContent: 'Habits' })] : []),
  ];
}

async function reviewForm() {
  const week = P.reviewWeek(game, new Date());
  const { done, planned, percent } = P.score(game, week);
  const last = game.reviews[week] ?? {};
  const area = (value) => el('textarea', { rows: 2, maxLength: 300, value: value ?? '' });
  const fields = [['What worked?', area(last.worked)], ['What got in the way?', area(last.blocked)], ['One change for next week', area(last.change)]];
  const whys = game.goals.filter((g) => g.why).map((g) => `${g.name}: ${g.why}`);
  const reminder = whys.length ? [['Why you are doing this', el('div', {}, ...whys.map((w) => el('small', { textContent: w })))]] : [];
  const title = planned ? `Week of ${week}: ${done}/${planned} done (${percent}%)` : `Week of ${week}`;
  const values = await ask(title, [...reminder, ...fields]);
  if (!values) return;
  const [worked, blocked, next] = values.slice(reminder.length);
  change(() => (game.reviews[week] = { worked, blocked, change: next }));
}

async function holidayForm() {
  const today = G.dayOf(new Date());
  const name = textField('Holiday');
  const day = () => el('input', { type: 'date', value: today, min: G.addDays(today, -LATE_DAYS), required: true });
  const from = day();
  const to = day();
  from.onchange = () => {
    if (to.value < from.value) to.value = from.value;
  };
  const values = await ask('Days off: no missed days', [['Reason (festival, illness, travel)', name], ['From', from], ['To', to]]);
  if (values && values[1] && values[2]) change(() => G.addHoliday(game, values[0] || 'Holiday', values[1], values[2], new Date()));
}

function holidayCard() {
  const today = G.dayOf(new Date());
  const upcoming = game.holidays.filter((h) => h.to >= today).sort((a, b) => a.from.localeCompare(b.from));
  return el('div', { className: 'card' },
    el('strong', { textContent: '🌴 Days off' }),
    el('small', { textContent: 'For festivals, illness or travel. Missed habits do not count. You can still tick them.' }),
    ...upcoming.map((h) =>
      el('div', { className: 'head' },
        el('div', { className: 'grow' }, h.name, el('small', { textContent: h.from === h.to ? h.from : `${h.from} to ${h.to}` })),
        iconButton('✕', `Remove ${h.name}`, () => remove(game.holidays, h, 'Missed days count again from today.')))),
    el('nav', {}, button('Add days off', holidayForm, { className: 'plain' })));
}

/** A short message after something good happens. */
function celebrate(result) {
  if (!result) return;
  const parts = [
    result.recovered ? `⚔️ Comeback quest complete: streak +${result.recovered}` : '',
    result.badge ? `🏅 ${result.badge}-day streak badge!` : '',
    result.comeback ? `💫 Comeback bonus +${result.comeback}` : '',
    result.loot ? `🎁 Surprise loot +${result.loot}` : '',
  ].filter(Boolean);
  if (!parts.length) return;
  const toast = $('toast');
  toast.textContent = parts.join('  •  ');
  toast.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (toast.hidden = true), 5000);
}

async function bossForm(boss, goalId) {
  const partOf = select([['', 'None'], ...game.goals.map((g) => [g.id, g.name])], boss?.goalId ?? goalId ?? '');
  const name = textField(boss?.name);
  const deadline = dateField(boss?.deadline);
  const tasks = el('textarea', { rows: 4, required: true, placeholder: 'One task on each line', value: boss?.tasks.map((t) => t.title).join('\n') ?? '' });
  const habit = select([['', 'None'], ...game.habits.map((h) => [h.id, `${h.icon} ${h.name}`])], boss?.habitId ?? '');
  const fields = boss?.won
    ? [['Name', name]]
    : [['Milestone', name], ['Deadline', deadline], ['Tasks', tasks], ['Part of year goal', partOf], ['Habit that also attacks it', habit]];
  // An escaped boss keeps its old date until the rematch.
  if (boss?.escaped) deadline.min = '';
  if (!(await ask(boss ? 'Edit boss' : 'New boss', fields))) return;
  const titles = tasks.value.split('\n').map((l) => l.trim()).filter(Boolean);
  const title = name.value.trim();
  if (!title || (!boss?.won && (!deadline.value || !titles.length))) return;
  change(() => {
    if (boss) G.editBoss(game, boss, { name: title, deadline: deadline.value, titles, habitId: habit.value }, new Date());
    else G.addBoss(game, title, deadline.value, titles, habit.value, new Date());
    if (!boss?.won) (boss ?? game.bosses.at(-1)).goalId = partOf.value || null;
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
  if (!G.isDone(habit, now)) {
    let result;
    change(() => (result = G.check(game, habit, now)));
    return celebrate(result);
  }
  let undone = false;
  change(() => (undone = G.uncheck(game, habit, now)));
  if (!undone) spent();
}

function count(habit, delta) {
  let result;
  change(() => (result = G.addCount(game, habit, delta, new Date())));
  if (!result) return spent();
  celebrate(result);
}

function repair(habit) {
  if (!confirm(`Repair ${habit.name} for ${G.REPAIR_COST} coins?`)) return;
  change(() => G.repair(game, habit, new Date()));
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
  const label = state === 'sound' ? art.buildingLabel(habit.icon, tier) : state === 'cracked' ? 'Cracked' : 'Ruins';
  return drawing(art.building(tier, state, habit.icon), `${habit.icon} ${label}`);
}

function habitRow(habit) {
  const now = new Date();
  const notes = [`🔥 ${habit.streak}`, `best ${habit.best}`];
  if (habit.perWeek < 7) notes.push(`${G.weekDone(habit, G.dayOf(now))}/${habit.perWeek} this week`);
  if (habit.kind === 'count') notes.push(`${G.countToday(habit, now)}/${habit.target} ${habit.unit}`);
  if (habit.kind === 'quit') notes.push(G.slipped(habit, now) ? 'slipped today' : 'tick if you stayed clean');
  const today = G.dayOf(now);
  const atMinimum = habit.log[today] === 0.5;
  if (habit.remindAt || habit.cue) notes.push([habit.remindAt, habit.cue].filter(Boolean).join(' '));
  if (G.isOff(game, habit, today)) notes.push('🌴 day off');
  else if (habit.misses === 1 && !G.isDone(habit, now)) notes.push('⚠️ missed once, do not miss twice');
  const comeback = G.comebackBonus(habit, today);
  if (comeback && !G.isDone(habit, now)) notes.push(`💫 comeback +${comeback}`);
  if (habit.quest && habit.quest.until >= today) {
    notes.push(`⚔️ quest ${habit.quest.done}/${G.QUEST_LENGTH} days to win back ${Math.floor(habit.quest.lost / 2)}`);
  }
  if (habit.minimum) notes.push(atMinimum ? `minimum done: ${habit.minimum}` : `minimum: ${habit.minimum}`);

  const controls = habit.kind === 'count'
    ? [iconButton('−', `Take one from ${habit.name}`, () => count(habit, -1)),
       iconButton('+', `Add one to ${habit.name}`, () => count(habit, 1)),
       el('span', { textContent: G.isDone(habit, now) ? '✅' : '' })]
    : [...(habit.kind === 'quit'
         ? [button('Slipped', () => slip(habit), { className: 'plain', disabled: G.isDone(habit, now) || G.slipped(habit, now) })]
         : []),
       ...(habit.minimum && !G.isDone(habit, now)
         ? [button(atMinimum ? '✓ Min' : 'Min', () => change(() => G.toggleMinimum(game, habit, new Date())),
             { className: 'plain', ariaLabel: `Minimum version of ${habit.name}`, ariaPressed: String(atMinimum) })]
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
    ...(G.condition(habit) === 'cracked'
      ? [button(`🔧 ${G.REPAIR_COST}`, () => repair(habit), {
          className: 'plain',
          disabled: !G.canRepair(game, habit),
          ariaLabel: `Repair ${habit.name} for ${G.REPAIR_COST} coins`,
        })]
      : []),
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

/** XP and level of each part of life. */
function areaCard() {
  return el('div', { className: 'card' },
    el('strong', { textContent: 'Areas' }),
    ...Object.entries(G.AREAS).map(([key, name]) => {
      const xp = game.areaXp[key] ?? 0;
      return el('div', {}, `${name}  •  level ${G.level({ xp })}`,
        el('small', { textContent: `${xp % G.XP_PER_LEVEL} of ${G.XP_PER_LEVEL} XP to the next level` }),
        el('progress', { className: 'area', max: G.XP_PER_LEVEL, value: xp % G.XP_PER_LEVEL }));
    }));
}

function statsView() {
  if (!game.habits.length) {
    return [areaCard(), el('p', { className: 'empty', textContent: 'Add a habit to start your history.' })];
  }
  const now = new Date();
  const reviews = Object.entries(game.reviews).sort(([a], [b]) => b.localeCompare(a)).slice(0, 4);
  const history = reviews.map(([week, r]) =>
    el('div', { className: 'card' },
      el('strong', { textContent: `Week of ${week}: ${P.score(game, week).percent}% done` }),
      ...[['Worked', r.worked], ['In the way', r.blocked], ['Change', r.change]]
        .filter(([, text]) => text)
        .map(([label, text]) => el('small', { textContent: `${label}: ${text}` }))));
  return [areaCard(), ...game.habits.map((habit) => {
    const { kept, days } = G.consistency(habit, now);
    const medals = G.badges(habit).map((n) => `🏅${n}`).join(' ');
    return el('div', { className: 'card' },
      el('div', { className: 'head' },
        el('span', { className: 'icon', textContent: habit.icon }),
        el('div', { className: 'grow' }, habit.name,
          el('small', { textContent: `${kept} of the last ${days} days  •  streak ${habit.streak}  •  best ${habit.best}` })),
        iconButton('🔔', `Reminder for ${habit.name}`, () => remind(habit)),
        iconButton('✎', `Edit ${habit.name}`, () => habitForm(habit)),
        iconButton('✕', `Remove ${habit.name}`, () => remove(game.habits, habit, 'Its building, streak and history are deleted for good.'))),
      ...(medals ? [el('div', { textContent: medals })] : []),
      calendar(habit));
  }), ...history];
}

/** The 12-week target of a goal with one small block per week. */
function quarterRows(goal) {
  const progress = P.quarterProgress(game, goal, new Date());
  if (!progress) return [];
  const { target, weeks, week } = progress;
  const done = weeks.reduce((sum, w) => sum + w.done, 0);
  const planned = weeks.reduce((sum, w) => sum + w.planned, 0);
  const when = week > P.CYCLE_WEEKS ? 'Cycle finished, set a new target' : `Week ${week} of ${P.CYCLE_WEEKS}`;
  return [
    el('div', {}, `🎯 ${target}`, el('small', { textContent: `${when}  •  ${done} of ${planned} actions done` })),
    el('div', { className: 'weeks' }, ...weeks.map((w, n) =>
      el('i', {
        className: !w.planned ? '' : w.done === w.planned ? 'full' : w.done ? 'part' : 'none',
        title: `Week ${n + 1}: ${w.done}/${w.planned}`,
      }))),
  ];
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
    ...(boss.escaped ? [button('Rematch', () => rematch(boss))] : []),
    ...(boss.won && !boss.kept ? [button('Keep it up with a habit', () => keepUp(boss.id), { className: 'plain' })] : []));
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
  return [village, ...attacking, ...goalWork(), ...game.habits.map(habitRow), ...(game.habits.length ? [holidayCard()] : [])];
}

const inOrder = (bosses) => [...bosses].sort((a, b) => a.won - b.won || a.deadline.localeCompare(b.deadline)).map(bossCard);

function goalsView() {
  const sections = game.goals.flatMap((goal) => {
    const milestones = game.bosses.filter((b) => b.goalId === goal.id);
    const won = milestones.filter((b) => b.won).length;
    const active = milestones.some(G.isActive);
    return [
      el('div', { className: 'card goal' },
        el('div', { className: 'head' },
          el('span', { className: 'icon', textContent: goal.main ? '⭐' : '🏰' }),
          el('div', { className: 'grow' }, goal.name,
            el('small', { textContent: `${won} of ${milestones.length} milestones won${active ? '' : ' • add the next one'}` })),
          iconButton('✎', `Edit ${goal.name}`, () => goalForm(goal)),
          iconButton('✕', `Remove ${goal.name}`, () => removeGoal(goal))),
        ...(goal.why ? [el('small', { textContent: `Why: ${goal.why}` })] : []),
        ...quarterRows(goal),
        button('New milestone', () => bossForm(undefined, goal.id), { className: active ? 'plain' : '' })),
      ...inOrder(milestones),
    ];
  });
  const others = game.bosses.filter((b) => !game.goals.some((g) => g.id === b.goalId));
  return [
    ...(game.goals.length ? sections : [el('p', { className: 'empty', textContent: 'Add 3 to 5 goals for the year, then give each a first milestone.' })]),
    ...(others.length ? [el('h3', { textContent: 'Other bosses' }), ...inOrder(others)] : []),
    el('nav', {}, button('New boss without a goal', () => bossForm(), { className: 'plain' })),
  ];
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

const VIEWS = { village: villageView, bosses: goalsView, stats: statsView, shop: shopView };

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

$('add').onclick = () => ({ village: habitForm, bosses: goalForm, shop: rewardForm })[tab]();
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
