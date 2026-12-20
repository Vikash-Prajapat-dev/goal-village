// Year goals, weekly plans and the list of goal work for today.
import * as G from './game.js';

export const MAX_GOALS = 5;
export const TODAY_LIMIT = 3;
export const CYCLE_WEEKS = 12;
export const TOP_BONUS = 10;
// Long enough to show a whole 12-week cycle.
const WEEKS_KEPT = 16;

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function addGoal(game, name, main, now) {
  if (game.goals.length >= MAX_GOALS) return null;
  const goal = { id: newId(), name, main, area: 'career', created: G.dayOf(now) };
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
    const item = old.get(key) ?? { id: newId(), goalId: entry.goalId, bossId: entry.bossId ?? null, title: entry.title, done: false, doneOn: null };
    // Milestone tasks are ticked in a list, so their time is left as it was.
    if (!entry.bossId) item.time = entry.time ?? '';
    next.set(key, item);
  }
  for (const [key, item] of old) if (item.done) next.set(key, item);
  game.plans[week] = [...next.values()];
  const limit = G.addDays(week, -7 * WEEKS_KEPT);
  for (const key of Object.keys(game.plans)) if (key < limit) delete game.plans[key];
}

/** Splits "7:00 Write the intro" into its time and its title. */
export function parseAction(line) {
  const found = /^([01]?\d|2[0-3])[:.]([0-5]\d)\s+(.+)$/.exec(line.trim());
  return found ? { time: `${found[1].padStart(2, '0')}:${found[2]}`, title: found[3] } : { time: '', title: line.trim() };
}

export const isTop = (game, item, now) => game.top?.day === G.dayOf(now) && game.top.id === item.id;

/** Chooses the one hardest action for today, worth extra coins. */
export function setTop(game, item, now) {
  if (isItemDone(game, item)) return;
  game.top = isTop(game, item, now) ? null : { day: G.dayOf(now), id: item.id };
}

/** Puts an action off until tomorrow. Refused at the end of the week, when planning carries it over. */
export function moveToTomorrow(game, item, now) {
  const today = G.dayOf(now);
  const tomorrow = G.addDays(today, 1);
  if (G.weekStart(tomorrow) !== G.weekStart(today) || isItemDone(game, item)) return false;
  item.day = tomorrow;
  if (isTop(game, item, now)) game.top = null;
  return true;
}

/** A new target starts a new 12-week cycle. */
export function setTarget(goal, target, now) {
  if (target === (goal.quarter?.target ?? '')) return;
  goal.quarter = target ? { target, start: G.weekStart(G.dayOf(now)) } : null;
}

/** Week by week tally of a goal's actions in its cycle. */
export function quarterProgress(game, goal, now) {
  if (!goal.quarter) return null;
  const { target, start } = goal.quarter;
  const days = (Date.parse(G.weekStart(G.dayOf(now))) - Date.parse(start)) / 86400000;
  const weeks = Array.from({ length: CYCLE_WEEKS }, (_, n) => {
    const items = (game.plans[G.addDays(start, 7 * n)] ?? []).filter((i) => i.goalId === goal.id);
    return { planned: items.length, done: items.filter((i) => isItemDone(game, i)).length };
  });
  return { target, weeks, week: Math.floor(days / 7) + 1 };
}

export function score(game, week) {
  const items = game.plans[week] ?? [];
  const done = items.filter((i) => isItemDone(game, i)).length;
  return { done, planned: items.length, percent: items.length ? Math.round((100 * done) / items.length) : 0 };
}

/** On Sunday you review the week ending; otherwise the last one, if it was planned. */
export function reviewWeek(game, now) {
  const today = G.dayOf(now);
  const current = G.weekStart(today);
  const previous = G.addDays(current, -7);
  return G.weekday(today) !== 0 && game.plans[previous] ? previous : current;
}

export function reviewDue(game, now) {
  const week = reviewWeek(game, now);
  const over = week < G.weekStart(G.dayOf(now)) || G.weekday(G.dayOf(now)) === 0;
  return over && Boolean(game.plans[week]?.length) && !game.reviews[week];
}

/** Today's goal work: what was finished today, then open actions: the top one, then main goals. */
export function todayItems(game, now) {
  const today = G.dayOf(now);
  const items = game.plans[G.weekStart(today)] ?? [];
  const done = items.filter((i) => i.doneOn === today);
  const main = new Set(game.goals.filter((g) => g.main).map((g) => g.id));
  const open = items
    .filter((i) => !isItemDone(game, i) && (i.day ?? '') <= today)
    .sort((a, b) => isTop(game, b, now) - isTop(game, a, now) || main.has(b.goalId) - main.has(a.goalId));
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
    item.paid = G.COINS_PER_CHECK + (isTop(game, item, now) ? TOP_BONUS : 0);
    item.area = game.goals.find((g) => g.id === item.goalId)?.area;
    game.coins += item.paid;
    G.gainXp(game, item.area, item.paid);
    return true;
  }
  // A defeated milestone and yesterday's work stay as they are.
  const paid = item.paid ?? G.COINS_PER_CHECK;
  if (item.doneOn !== today || game.coins < paid || boss?.won) return false;
  if (task?.done && G.isActive(boss)) G.toggleTask(game, boss, task, now);
  item.done = false;
  item.doneOn = null;
  game.coins -= paid;
  G.gainXp(game, item.area, -paid);
  return true;
}
