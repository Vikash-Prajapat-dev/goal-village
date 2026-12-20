// Game rules, kept free of page code so they can be tested on their own.

export const COINS_PER_CHECK = 10;
export const XP_PER_CHECK = 10;
export const MAX_FREEZES = 3;
export const MISSES_TO_RUIN = 3;
export const XP_PER_LEVEL = 100;
export const HP_PER_TASK = 30;
export const HABIT_HIT = 5;
const LOG_DAYS = 400;

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date as yyyy-MM-dd. These strings sort in date order. */
export const dayOf = (t) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;

/** Shifts a date key, using UTC so daylight saving cannot skip a day. */
export const addDays = (key, n) =>
  new Date(Date.parse(`${key}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** 0 is Sunday. */
export const weekday = (key) => new Date(`${key}T00:00:00Z`).getUTCDay();

/** The Monday that starts the week holding this day. */
export const weekStart = (key) => addDays(key, -((weekday(key) + 6) % 7));

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const freshGame = (now) => ({
  settled: addDays(dayOf(now), -1),
  habits: [],
  bosses: [],
  goals: [],
  plans: {},
  rewards:[{ name: 'Movie night', cost: 100 }],
  coins: 0,
  xp: 0,
  freezes: 0,
  penaltyDue: false,
  penaltyTask: '20 pushups',
});

const wholeBetween = (v, low, high, fallback) => (Number.isInteger(v) && v >= low && v <= high ? v : fallback);

/** Keeps the settings of a habit inside the values the rules understand. */
function normalise(h) {
  h.kind = ['build', 'quit', 'count'].includes(h.kind) ? h.kind : 'build';
  h.perWeek = h.kind === 'quit' ? 7 : wholeBetween(h.perWeek, 1, 7, 7);
  h.target = h.kind === 'count' ? wholeBetween(h.target, 1, 100000, 1) : 1;
  h.unit = typeof h.unit === 'string' ? h.unit : '';
}

/** Fills in what older saves and backups do not have yet. */
export function upgrade(game) {
  game.bosses ??= [];
  game.goals ??= [];
  game.plans ??= {};
  for (const h of game.habits) {
    h.id ??= newId();
    normalise(h);
    h.count ??= 0;
    h.countOn ??= null;
    h.slipOn ??= null;
    h.log ??= h.doneOn ? { [h.doneOn]: 1 } : {};
  }
  return game;
}

/** Reads a backup file. Throws if it is not a Goal Village save. */
export function parseBackup(text) {
  const data = JSON.parse(text);
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const isCount = (v) => Number.isFinite(v) && v >= 0;
  const isText = (v) => typeof v === 'string';
  const all = (list, ok) => Array.isArray(list) && list.every((item) => item && ok(item));
  const valid =
    data &&
    isDate(data.settled) &&
    [data.coins, data.xp, data.freezes].every(isCount) &&
    typeof data.penaltyDue === 'boolean' &&
    isText(data.penaltyTask) &&
    all(data.habits, (h) => isText(h.name) && isText(h.icon) && isDate(h.created) && [h.streak, h.best, h.misses].every(isCount) &&
      (h.log === undefined || (h.log !== null && typeof h.log === 'object'))) &&
    all(data.rewards, (r) => isText(r.name) && isCount(r.cost)) &&
    all(data.goals ?? [], (g) => isText(g.id) && isText(g.name) && isDate(g.created)) &&
    typeof (data.plans ?? {}) === 'object' &&
    Object.values(data.plans ?? {}).every((week) => all(week, (i) => isText(i.title) && isText(i.goalId))) &&
    all(data.bosses ?? [], (b) => isText(b.name) && isDate(b.deadline) && isCount(b.damage) && all(b.tasks, (t) => isText(t.title)));
  if (!valid) throw new Error('This file is not a Goal Village backup.');
  return upgrade(data);
}

export const level = (game) => 1 + Math.floor(game.xp / XP_PER_LEVEL);

export const isDone = (habit, now) => habit.doneOn === dayOf(now);

export const slipped = (habit, now) => habit.slipOn === dayOf(now);

export const countToday = (habit, now) => (habit.countOn === dayOf(now) ? habit.count : 0);

/** Full check-ins in the week of this day, up to and including it. */
export function weekDone(habit, day) {
  let done = 0;
  for (let d = weekStart(day); d <= day; d = addDays(d, 1)) if (habit.log[d] === 1) done++;
  return done;
}

export const condition = (habit) =>
  habit.misses === 0 ? 'sound' : habit.misses < MISSES_TO_RUIN ? 'cracked' : 'ruined';

/** Buildings keep the size earned by the best streak. */
export const tier = (habit) =>
  habit.best >= 100 ? 'Landmark' : habit.best >= 30 ? 'House' : habit.best >= 7 ? 'Hut' : 'Tent';

/** Days kept out of the last 30, or since the habit began. */
export function consistency(habit, now) {
  let kept = 0;
  let days = 0;
  for (let d = dayOf(now), i = 0; i < 30 && d >= habit.created; d = addDays(d, -1), i++) {
    days++;
    if (habit.log[d] === 1) kept++;
  }
  return { kept, days };
}

export function addHabit(game, name, icon, now, options = {}) {
  settle(game, now);
  const habit = {
    id: newId(),
    name,
    icon,
    created: dayOf(now),
    streak: 0,
    best: 0,
    misses: 0,
    doneOn: null,
    undo: null,
    count: 0,
    countOn: null,
    slipOn: null,
    log: {},
    ...options,
  };
  normalise(habit);
  game.habits.push(habit);
}

export function editHabit(game, habit, changes, now) {
  settle(game, now);
  Object.assign(habit, changes);
  normalise(habit);
}

export const maxHp = (boss) => boss.tasks.length * HP_PER_TASK;

export const hp = (boss) =>
  boss.won ? 0 : Math.max(0, maxHp(boss) - boss.tasks.filter((t) => t.done).length * HP_PER_TASK - boss.damage);

export const isActive = (boss) => !boss.won && !boss.escaped;

export function addBoss(game, name, deadline, titles, habitId, now) {
  settle(game, now);
  game.bosses.push({
    id: newId(),
    name,
    deadline,
    habitId: habitId || null,
    tasks: titles.map((title) => ({ title, done: false })),
    damage: 0,
    won: false,
    escaped: false,
  });
}

function claimVictory(game, boss) {
  if (!isActive(boss) || hp(boss) > 0) return;
  boss.won = true;
  game.coins += maxHp(boss);
  game.xp += maxHp(boss);
}

/** Tasks that keep their title stay ticked. A defeated boss only changes name. */
export function editBoss(game, boss, { name, deadline, titles, habitId }, now) {
  settle(game, now);
  boss.name = name;
  if (boss.won) return;
  boss.deadline = deadline;
  boss.habitId = habitId || null;
  const done = boss.tasks.filter((t) => t.done).map((t) => t.title);
  boss.tasks = titles.map((title) => {
    const at = done.indexOf(title);
    if (at >= 0) done.splice(at, 1);
    return { title, done: at >= 0 };
  });
  boss.damage = Math.min(boss.damage, Math.floor(maxHp(boss) / 2));
  claimVictory(game, boss);
}

export function toggleTask(game, boss, task, now) {
  settle(game, now);
  if (!isActive(boss)) return;
  task.done = !task.done;
  claimVictory(game, boss);
}

/** An escaped boss returns with half of the habit damage healed. */
export function rematch(game, boss, deadline) {
  boss.deadline = deadline;
  boss.escaped = false;
  boss.damage = Math.floor(boss.damage / 2);
  claimVictory(game, boss);
}

function damage(game, habit) {
  habit.misses++;
  if (habit.misses >= MISSES_TO_RUIN) game.penaltyDue = true;
}

/** A missed day or week costs a freeze if there is a streak to protect. */
function miss(game, habit) {
  if (habit.streak > 0 && game.freezes > 0) {
    game.freezes--;
    return;
  }
  habit.streak = 0;
  damage(game, habit);
}

function settleDay(game, h, day) {
  if (h.perWeek < 7) {
    // Weekly habits are judged once, on Sunday.
    if (weekday(day) !== 0) return;
    const monday = weekStart(day);
    let possible = 0;
    for (let d = monday; d <= day; d = addDays(d, 1)) if (d > h.created) possible++;
    if (weekDone(h, day) < Math.min(h.perWeek, possible)) miss(game, h);
    return;
  }
  // A habit's first day is a grace day.
  if (h.created >= day) return;
  if (h.doneOn && h.doneOn >= day) return;
  if (h.slipOn === day) return;
  // Reaching half of a measured goal protects the streak, without paying coins.
  if ((h.log[day] ?? 0) >= 0.5) return;
  miss(game, h);
}

function strikeOverdueBosses(game, today) {
  for (const boss of game.bosses) {
    if (!isActive(boss) || boss.deadline >= today) continue;
    boss.escaped = true;
    for (const h of game.habits) damage(game, h);
  }
}

/** Counts every finished day since the last visit. */
export function settle(game, now) {
  const today = dayOf(now);
  for (let day = addDays(game.settled, 1); day < today; day = addDays(day, 1)) {
    for (const h of game.habits) settleDay(game, h, day);
    game.settled = day;
  }
  strikeOverdueBosses(game, today);
}

export function check(game, habit, now) {
  settle(game, now);
  if (isDone(habit, now) || slipped(habit, now)) return;
  const today = dayOf(now);
  const { streak, best, misses, doneOn } = habit;
  const before = { streak, best, misses, doneOn, freeze: false, hits: [] };
  habit.doneOn = today;
  habit.log[today] = 1;
  for (const d of Object.keys(habit.log)) if (d < addDays(today, -LOG_DAYS)) delete habit.log[d];
  habit.streak++;
  habit.misses = 0;
  habit.best = Math.max(habit.best, habit.streak);
  if (habit.streak % 7 === 0 && game.freezes < MAX_FREEZES) {
    game.freezes++;
    before.freeze = true;
  }
  game.coins += COINS_PER_CHECK;
  game.xp += XP_PER_CHECK;
  for (const boss of game.bosses) {
    if (!isActive(boss) || boss.habitId !== habit.id) continue;
    // Habits can take at most half of a boss, so its tasks still matter.
    const hit = Math.min(HABIT_HIT, Math.floor(maxHp(boss) / 2) - boss.damage);
    if (hit <= 0) continue;
    boss.damage += hit;
    before.hits.push({ boss: boss.id, hit });
    claimVictory(game, boss);
  }
  habit.undo = before;
}

/** Reverts today's check-in. Refused once its coins have been spent. */
export function uncheck(game, habit, now) {
  const before = habit.undo;
  if (!isDone(habit, now) || !before || game.coins < COINS_PER_CHECK) return false;
  const { freeze, hits = [], ...previous } = before;
  Object.assign(habit, previous, { undo: null });
  delete habit.log[dayOf(now)];
  if (freeze && game.freezes > 0) game.freezes--;
  game.coins -= COINS_PER_CHECK;
  game.xp -= XP_PER_CHECK;
  for (const { boss: id, hit } of hits) {
    const boss = game.bosses.find((b) => b.id === id);
    if (boss && !boss.won) boss.damage = Math.max(0, boss.damage - hit);
  }
  return true;
}

/** Adds to or takes from today's amount of a measured habit. */
export function addCount(game, habit, delta, now) {
  settle(game, now);
  const today = dayOf(now);
  const next = Math.max(0, countToday(habit, now) + delta);
  if (next < habit.target && isDone(habit, now) && !uncheck(game, habit, now)) return false;
  habit.count = next;
  habit.countOn = today;
  if (next >= habit.target) check(game, habit, now);
  else if (next > 0) habit.log[today] = next / habit.target;
  else delete habit.log[today];
  return true;
}

/** A slip on a habit being quit ends the streak at once. Freezes do not cover it. */
export function slip(game, habit, now) {
  settle(game, now);
  if (isDone(habit, now) || slipped(habit, now)) return;
  habit.slipOn = dayOf(now);
  habit.streak = 0;
  habit.undo = null;
  damage(game, habit);
}

/** Unlocks the shop and turns ruins back into cracked buildings. */
export function completePenalty(game) {
  game.penaltyDue = false;
  for (const h of game.habits) if (condition(h) === 'ruined') h.misses = 1;
}

export const canBuy = (game, reward) => !game.penaltyDue && game.coins >= reward.cost;

export function buy(game, reward) {
  if (!canBuy(game, reward)) return false;
  game.coins -= reward.cost;
  return true;
}

/** A Google Calendar link for a daily reminder at the given HH:MM. */
export function reminderUrl(name, time, now, timeZone) {
  const date = dayOf(now).replaceAll('-', '');
  const start = `${date}T${time.replace(':', '')}00`;
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Goal Village: ${name}`,
    dates: `${start}/${start}`,
    recur: 'RRULE:FREQ=DAILY',
    ctz: timeZone,
  });
  return `https://calendar.google.com/calendar/render?${query}`;
}
