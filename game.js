// Game rules, kept free of page code so they can be tested on their own.

export const COINS_PER_CHECK = 10;
export const XP_PER_CHECK = 10;
export const MAX_FREEZES = 3;
export const MISSES_TO_RUIN = 3;
export const XP_PER_LEVEL = 100;
export const HP_PER_TASK = 30;
export const HABIT_HIT = 5;
export const PAY = { normal: COINS_PER_CHECK, hard: 15, max: 20 };
export const BADGES = [3, 7, 30, 100];
export const BONUS = 10;
export const LOOT_COINS = 20;
export const REPAIR_COST = 30;
export const QUEST_LENGTH = 3;
const QUEST_DAYS = 14;
const LOG_DAYS = 400;
const MISS_DAYS = 21;

export const AREAS = { health: 'Health', mind: 'Mind', career: 'Career', social: 'Social' };
const ICON_AREA = { '📚': 'mind', '🧘': 'mind', '📵': 'mind', '💻': 'career' };
export const areaFor = (icon) => ICON_AREA[icon] ?? 'health';

/** Adds XP, or takes it back with a negative amount, overall and in one area. */
export function gainXp(game, area, amount) {
  game.xp += amount;
  if (Object.hasOwn(AREAS, area)) game.areaXp[area] = Math.max(0, (game.areaXp[area] ?? 0) + amount);
}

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
  reviews: {},
  holidays: [],
  areaXp: {},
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
  h.difficulty = Object.hasOwn(PAY, h.difficulty) ? h.difficulty : 'normal';
  // Seven days off would leave nothing to do, so that is ignored.
  const off = Array.isArray(h.offDays) ? [...new Set(h.offDays)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  h.offDays = off.length < 7 ? off : [];
  h.minimum = h.kind === 'build' && typeof h.minimum === 'string' ? h.minimum : '';
  h.cue = typeof h.cue === 'string' ? h.cue : '';
  h.missed = Array.isArray(h.missed) ? h.missed : [];
  h.area = Object.hasOwn(AREAS, h.area) ? h.area : areaFor(h.icon);
  h.quest = Number.isFinite(h.quest?.lost) && Number.isFinite(h.quest.done) && typeof h.quest.until === 'string' ? h.quest : null;
  h.recovered = h.recovered ?? null;
}

/** Fills in what older saves and backups do not have yet. */
export function upgrade(game) {
  game.bosses ??= [];
  game.goals ??= [];
  game.plans ??= {};
  game.reviews ??= {};
  game.holidays ??= [];
  game.areaXp ??= {};
  for (const g of game.goals) g.area = Object.hasOwn(AREAS, g.area) ? g.area : 'career';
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
    typeof (data.reviews ?? {}) === 'object' &&
    Object.values(data.areaXp ?? {}).every(isCount) &&
    all(data.holidays ?? [], (h) => isText(h.name) && isDate(h.from) && isDate(h.to)) &&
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
  const goal = game.goals.find((g) => g.id === boss.goalId);
  const habit = game.habits.find((h) => h.id === boss.habitId);
  gainXp(game, goal?.area ?? habit?.area, maxHp(boss));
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

export const isHoliday = (game, day) => game.holidays.some((x) => x.from <= day && day <= x.to);

/** A weekly off day of this habit, or a holiday for all of them. */
export const isOff = (game, habit, day) => habit.offDays.includes(weekday(day)) || isHoliday(game, day);

/** Whether a finished day, or the week ending on it, needs no penalty. */
function excused(game, h, day) {
  if (h.perWeek === 7) return isOff(game, h, day) || (h.log[day] ?? 0) >= 0.5;
  let possible = 0;
  let kept = 0;
  for (let d = weekStart(day); d <= day; d = addDays(d, 1)) {
    if (d > h.created && !isOff(game, h, d)) possible++;
    if ((h.log[d] ?? 0) >= 0.5) kept++;
  }
  return kept >= Math.min(h.perWeek, possible);
}

/** Ends a streak, and offers a quest to win half of it back. */
function breakStreak(h, day) {
  const open = h.quest && h.quest.until >= day;
  if (h.streak > 1 && (!open || h.streak > h.quest.lost)) {
    h.quest = { lost: h.streak, done: 0, from: day, until: addDays(day, QUEST_DAYS) };
  }
  h.streak = 0;
}

/**
 * One miss only warns. A second in a row costs a freeze if there is a streak
 * to protect, and otherwise ends it.
 */
function miss(game, habit, day) {
  // The quest asks for days in a row.
  if (habit.quest) habit.quest.done = 0;
  const entry = { day, streak: habit.streak, misses: habit.misses, froze: false };
  habit.missed = [...habit.missed.filter((m) => m.day > addDays(day, -MISS_DAYS)), entry];
  if (habit.misses === 0) {
    habit.misses = 1;
    return;
  }
  if (habit.streak > 0 && game.freezes > 0) {
    game.freezes--;
    entry.froze = true;
    return;
  }
  breakStreak(habit, day);
  damage(game, habit);
}

function settleDay(game, h, day) {
  if (h.perWeek < 7) {
    // Weekly habits are judged once, on Sunday.
    if (weekday(day) === 0 && !excused(game, h, day)) miss(game, h, day);
    return;
  }
  // A habit's first day is a grace day.
  if (h.created >= day) return;
  if (h.doneOn && h.doneOn >= day) return;
  if (h.slipOn === day) return;
  // The minimum version, or half of a measured goal, protects the streak without paying coins.
  if ((h.log[day] ?? 0) >= 0.5) {
    h.misses = 0;
    return;
  }
  if (!isOff(game, h, day)) miss(game, h, day);
}

/** Takes back misses that a holiday added afterwards now covers. */
function forgive(game, h) {
  const wrong = h.missed.filter((m) => excused(game, h, m.day));
  if (!wrong.length) return false;
  const first = wrong[0];
  const stillMissed = h.missed.some((m) => m.day > first.day && !wrong.includes(m));
  game.freezes = Math.min(MAX_FREEZES, game.freezes + wrong.filter((m) => m.froze).length);
  h.missed = h.missed.filter((m) => !wrong.includes(m));
  if (stillMissed) return true;
  // A break that never happened needs no quest, and nothing a quest paid back.
  const undone = (break_) => break_ && wrong.some((m) => m.day === break_.from);
  if (undone(h.quest)) h.quest = null;
  if (undone(h.recovered)) {
    h.streak = Math.max(0, h.streak - h.recovered.days);
    h.recovered = null;
  }
  if (h.doneOn && h.doneOn > first.day) {
    // Checked in since: give the old streak back only if it had been reset.
    if (wrong.some((m) => m.misses > 0 && !m.froze)) h.streak += first.streak;
    h.best = Math.max(h.best, h.streak);
  } else {
    h.streak = first.streak;
    h.misses = first.misses;
  }
  return true;
}

export function addHoliday(game, name, from, to, now) {
  settle(game, now);
  game.holidays.push({ id: newId(), name, from, to: to < from ? from : to });
  const forgiven = game.habits.map((h) => forgive(game, h)).includes(true);
  if (forgiven && !game.habits.some((h) => condition(h) === 'ruined')) game.penaltyDue = false;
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

/** A reward now and then. Fixed by habit and date, so undoing cannot reroll it. */
export const loot = {
  roll: (habit, day) => [...`${habit.id}${day}`].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7) % 10 === 0,
};

/** Restarting pays extra, and double on a Monday or the 1st. */
export function comebackBonus(habit, day) {
  // A repair clears the cracks, so a day missed since the last check-in counts too.
  const broke = habit.misses > 0 || habit.quest?.until >= day || habit.missed?.some((m) => m.day > (habit.doneOn ?? ''));
  if (habit.streak > 0 || !broke) return 0;
  return weekday(day) === 1 || day.endsWith('-01') ? BONUS * 2 : BONUS;
}

export const badges = (habit) => BADGES.filter((n) => habit.best >= n);

/** Marks or unmarks today's minimum version of a habit. */
export function toggleMinimum(game, habit, now) {
  settle(game, now);
  const today = dayOf(now);
  if (!habit.minimum || isDone(habit, now)) return;
  if (habit.log[today]) delete habit.log[today];
  else habit.log[today] = 0.5;
}

export function check(game, habit, now) {
  settle(game, now);
  if (isDone(habit, now) || slipped(habit, now)) return;
  const today = dayOf(now);
  const { streak, best, misses, doneOn } = habit;
  const comeback = comebackBonus(habit, today);
  const lucky = loot.roll(habit, today) ? LOOT_COINS : 0;
  const pay = PAY[habit.difficulty] + comeback + lucky;
  if (habit.quest && habit.quest.until < today) habit.quest = null;
  const quest = habit.quest && { ...habit.quest };
  const before = { streak, best, misses, doneOn, quest, recovered: habit.recovered, area: habit.area, pay, freeze: false, hits: [] };
  habit.doneOn = today;
  habit.log[today] = 1;
  for (const d of Object.keys(habit.log)) if (d < addDays(today, -LOG_DAYS)) delete habit.log[d];
  habit.streak++;
  habit.misses = 0;
  if (habit.streak % 7 === 0 && game.freezes < MAX_FREEZES) {
    game.freezes++;
    before.freeze = true;
  }
  let recovered = 0;
  if (habit.quest && ++habit.quest.done >= QUEST_LENGTH) {
    recovered = Math.floor(habit.quest.lost / 2);
    habit.streak += recovered;
    habit.recovered = { from: habit.quest.from, days: recovered };
    habit.quest = null;
  }
  habit.best = Math.max(habit.best, habit.streak);
  game.coins += pay;
  gainXp(game, habit.area, pay);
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
  // A quest can jump past a badge, so look for any newly passed.
  const badge = BADGES.filter((n) => n > best && n <= habit.streak).pop() ?? 0;
  return { pay, comeback, loot: lucky, badge, recovered };
}

/** Reverts today's check-in. Refused once its coins have been spent. */
export function uncheck(game, habit, now) {
  const before = habit.undo;
  const paid = before?.pay ?? COINS_PER_CHECK;
  if (!isDone(habit, now) || !before || game.coins < paid) return false;
  const { freeze, hits = [], pay, area, ...previous } = before;
  Object.assign(habit, previous, { undo: null });
  delete habit.log[dayOf(now)];
  if (freeze && game.freezes > 0) game.freezes--;
  game.coins -= paid;
  gainXp(game, area, -paid);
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
  let result;
  if (next >= habit.target) result = check(game, habit, now);
  else if (next > 0) habit.log[today] = next / habit.target;
  else delete habit.log[today];
  return result ?? true;
}

/** A slip on a habit being quit ends the streak at once. Freezes do not cover it. */
export function slip(game, habit, now) {
  settle(game, now);
  if (isDone(habit, now) || slipped(habit, now)) return;
  habit.slipOn = dayOf(now);
  if (habit.quest) habit.quest.done = 0;
  breakStreak(habit, habit.slipOn);
  habit.undo = null;
  damage(game, habit);
}

/** Coins mend a cracked building. Ruins and a due penalty cannot be bought off. */
export const canRepair = (game, habit) =>
  condition(habit) === 'cracked' && !game.penaltyDue && game.coins >= REPAIR_COST;

export function repair(game, habit, now) {
  settle(game, now);
  if (!canRepair(game, habit)) return false;
  game.coins -= REPAIR_COST;
  habit.misses = 0;
  return true;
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
