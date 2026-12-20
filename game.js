// Game rules, kept free of page code so they can be tested on their own.

export const COINS_PER_CHECK = 10;
export const XP_PER_CHECK = 10;
export const MAX_FREEZES = 3;
export const MISSES_TO_RUIN = 3;
export const XP_PER_LEVEL = 100;

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date as yyyy-MM-dd. These strings sort in date order. */
export const dayOf = (t) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;

/** Shifts a date key, using UTC so daylight saving cannot skip a day. */
export const addDays = (key, n) =>
  new Date(Date.parse(`${key}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export const freshGame = (now) => ({
  settled: addDays(dayOf(now), -1),
  habits: [],
  rewards: [{ name: 'Movie night', cost: 100 }],
  coins: 0,
  xp: 0,
  freezes: 0,
  penaltyDue: false,
  penaltyTask: '20 pushups',
});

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
}

export function check(game, habit, now) {
  settle(game, now);
  if (isDone(habit, now)) return;
  const { streak, best, misses, doneOn } = habit;
  const before = { streak, best, misses, doneOn, freeze: false };
  habit.doneOn = dayOf(now);
  habit.streak++;
  habit.misses = 0;
  habit.best = Math.max(habit.best, habit.streak);
  if (habit.streak % 7 === 0 && game.freezes < MAX_FREEZES) {
    game.freezes++;
    before.freeze = true;
  }
  habit.undo = before;
  game.coins += COINS_PER_CHECK;
  game.xp += XP_PER_CHECK;
}

/** Reverts today's check-in. Refused once its coins have been spent. */
export function uncheck(game, habit, now) {
  const before = habit.undo;
  if (!isDone(habit, now) || !before || game.coins < COINS_PER_CHECK) return false;
  const { freeze, ...previous } = before;
  Object.assign(habit, previous, { undo: null });
  if (freeze && game.freezes > 0) game.freezes--;
  game.coins -= COINS_PER_CHECK;
  game.xp -= XP_PER_CHECK;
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
