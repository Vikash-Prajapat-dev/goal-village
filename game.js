// Game rules, kept free of page code so they can be tested on their own.

export const COINS_PER_CHECK = 10;
export const XP_PER_CHECK = 10;
export const MAX_FREEZES = 3;
export const MISSES_TO_RUIN = 3;
export const XP_PER_LEVEL = 100;
export const HP_PER_TASK = 30;
export const HABIT_HIT = 5;

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date as yyyy-MM-dd. These strings sort in date order. */
export const dayOf = (t) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;

/** Shifts a date key, using UTC so daylight saving cannot skip a day. */
export const addDays = (key, n) =>
  new Date(Date.parse(`${key}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const freshGame = (now) => ({
  settled: addDays(dayOf(now), -1),
  habits: [],
  bosses: [],
  rewards: [{ name: 'Movie night', cost: 100 }],
  coins: 0,
  xp: 0,
  freezes: 0,
  penaltyDue: false,
  penaltyTask: '20 pushups',
});

/** Fills in what older saves and backups do not have yet. */
export function upgrade(game) {
  game.bosses ??= [];
  for (const h of game.habits) h.id ??= newId();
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
    all(data.habits, (h) => isText(h.name) && isText(h.icon) && isDate(h.created) && [h.streak, h.best, h.misses].every(isCount)) &&
    all(data.rewards, (r) => isText(r.name) && isCount(r.cost)) &&
    all(data.bosses ?? [], (b) => isText(b.name) && isDate(b.deadline) && isCount(b.damage) && all(b.tasks, (t) => isText(t.title)));
  if (!valid) throw new Error('This file is not a Goal Village backup.');
  return upgrade(data);
}

export const level = (game) => 1 + Math.floor(game.xp / XP_PER_LEVEL);

export const isDone = (habit, now) => habit.doneOn === dayOf(now);

export const condition = (habit) =>
  habit.misses === 0 ? 'sound' : habit.misses < MISSES_TO_RUIN ? 'cracked' : 'ruined';

/** Buildings keep the size earned by the best streak. */
export const tier = (habit) =>
  habit.best >= 100 ? 'Landmark' : habit.best >= 30 ? 'House' : habit.best >= 7 ? 'Hut' : 'Tent';

export function addHabit(game, name, icon, now) {
  settle(game, now);
  game.habits.push({
    id: newId(),
    name,
    icon,
    created: dayOf(now),
    streak: 0,
    best: 0,
    misses: 0,
    doneOn: null,
    undo: null,
  });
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

function strikeOverdueBosses(game, today) {
  for (const boss of game.bosses) {
    if (!isActive(boss) || boss.deadline >= today) continue;
    boss.escaped = true;
    for (const h of game.habits) {
      h.misses++;
      if (h.misses >= MISSES_TO_RUIN) game.penaltyDue = true;
    }
  }
}

/** Counts every finished day since the last visit. */
export function settle(game, now) {
  const today = dayOf(now);
  for (let day = addDays(game.settled, 1); day < today; day = addDays(day, 1)) {
    for (const h of game.habits) {
      // A habit's first day is a grace day.
      if (h.created >= day) continue;
      if (h.doneOn && h.doneOn >= day) continue;
      if (h.streak > 0 && game.freezes > 0) {
        game.freezes--;
        continue;
      }
      h.streak = 0;
      h.misses++;
      if (h.misses >= MISSES_TO_RUIN) game.penaltyDue = true;
    }
    game.settled = day;
  }
  strikeOverdueBosses(game, today);
}

export function check(game, habit, now) {
  settle(game, now);
  if (isDone(habit, now)) return;
  const { streak, best, misses, doneOn } = habit;
  const before = { streak, best, misses, doneOn, freeze: false, hits: [] };
  habit.doneOn = dayOf(now);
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
  if (freeze && game.freezes > 0) game.freezes--;
  game.coins -= COINS_PER_CHECK;
  game.xp -= XP_PER_CHECK;
  for (const { boss: id, hit } of hits) {
    const boss = game.bosses.find((b) => b.id === id);
    if (boss && !boss.won) boss.damage = Math.max(0, boss.damage - hit);
  }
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
