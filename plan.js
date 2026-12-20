// Year goals, weekly plans and the list of goal work for today.
import * as G from './game.js';

export const MAX_GOALS = 5;
export const TODAY_LIMIT = 3;
const WEEKS_KEPT = 8;

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function addGoal(game, name, main, now) {
  if (game.goals.length >= MAX_GOALS) return null;
  const goal = { id: newId(), name, main, created: G.dayOf(now) };
  game.goals.push(goal);
  return goal;
}

/** Its milestones stay as bosses of their own; its planned actions go. */
export function removeGoal(game, goal) {
  game.goals.splice(game.goals.indexOf(goal), 1);
  for (const boss of game.bosses) if (boss.goalId === goal.id) boss.goalId = null;
  for (const week of Object.keys(game.plans)) game.plans[week] = game.plans[week].filter((i) => i.goalId !== goal.id);
}

/**
 * On Sunday you plan the week ahead; otherwise the one you are in. A first
 * ever plan covers the current week, so there is something to do today.
 */
export function planningWeek(now, plans) {
  const today = G.dayOf(now);
  const ahead = G.weekday(today) === 0 && Object.keys(plans).length > 0;
  return ahead ? G.addDays(today, 1) : G.weekStart(today);
}

function linked(game, item) {
  const boss = item.bossId ? game.bosses.find((b) => b.id === item.bossId) : null;
  return { boss, task: boss?.tasks.find((t) => t.title === item.title) };
}

/** Done here, or ticked on its milestone. */
export const isItemDone = (game, item) => item.done || Boolean(linked(game, item).task?.done);

export const itemKey = (i) => JSON.stringify([i.goalId, i.bossId ?? null, i.title]);

/** Saves a week's actions. Finished ones are kept, since they were paid for. */
export function savePlan(game, week, entries) {
  const old = new Map((game.plans[week] ?? []).map((i) => [itemKey(i), i]));
  const next = new Map();
  for (const entry of entries) {
    const key = itemKey(entry);
    next.set(key, old.get(key) ?? { id: newId(), goalId: entry.goalId, bossId: entry.bossId ?? null, title: entry.title, done: false, doneOn: null });
  }
  for (const [key, item] of old) if (item.done) next.set(key, item);
  game.plans[week] = [...next.values()];
  const limit = G.addDays(week, -7 * WEEKS_KEPT);
  for (const key of Object.keys(game.plans)) if (key < limit) delete game.plans[key];
}

/** Today's goal work: what was finished today, then open actions, main goals first. */
export function todayItems(game, now) {
  const today = G.dayOf(now);
  const items = game.plans[G.weekStart(today)] ?? [];
  const done = items.filter((i) => i.doneOn === today);
  const main = new Set(game.goals.filter((g) => g.main).map((g) => g.id));
  const open = items
    .filter((i) => !isItemDone(game, i))
    .sort((a, b) => main.has(b.goalId) - main.has(a.goalId));
  return [...done, ...open.slice(0, Math.max(0, TODAY_LIMIT - done.length))];
}

/** Ticks or unticks an action. Returns false if it cannot be undone. */
export function toggleItem(game, item, now) {
  G.settle(game, now);
  const today = G.dayOf(now);
  const { boss, task } = linked(game, item);
  if (!item.done) {
    if (task?.done) return false;
    if (task && G.isActive(boss)) G.toggleTask(game, boss, task, now);
    item.done = true;
    item.doneOn = today;
    game.coins += G.COINS_PER_CHECK;
    game.xp += G.XP_PER_CHECK;
    return true;
  }
  // A defeated milestone and yesterday's work stay as they are.
  if (item.doneOn !== today || game.coins < G.COINS_PER_CHECK || boss?.won) return false;
  if (task?.done && G.isActive(boss)) G.toggleTask(game, boss, task, now);
  item.done = false;
  item.doneOn = null;
  game.coins -= G.COINS_PER_CHECK;
  game.xp -= G.XP_PER_CHECK;
  return true;
}
