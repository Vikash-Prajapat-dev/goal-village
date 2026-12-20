// Writes habit reminders and boss deadlines to a Google Calendar of the app's own.
import { GOOGLE_CLIENT_ID } from './config.js';
import { addDays, dayOf, isActive, weekStart, weekday } from './game.js';
import { isItemDone } from './plan.js';

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

// Limits the app to calendars it created itself.
const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const API = 'https://www.googleapis.com/calendar/v3';
const TAG = { private: { app: 'goal-village' } };

export const configured = Boolean(GOOGLE_CLIENT_ID);

/** Loads Google's sign-in script early, so the popup can open straight from a tap. */
export function preload() {
  if (!configured || document.getElementById('google-sign-in')) return;
  const script = document.createElement('script');
  script.id = 'google-sign-in';
  script.src = 'https://accounts.google.com/gsi/client';
  script.async = true;
  document.head.append(script);
}

/** Asks Google for a token that lasts about an hour. It is never stored. */
function getToken() {
  return new Promise((resolve, reject) => {
    if (!globalThis.google?.accounts) {
      preload();
      reject(new Error('Google sign-in is still loading. Check your connection and try again.'));
      return;
    }
    google.accounts.oauth2
      .initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: SCOPE,
        callback: (reply) => (reply.access_token ? resolve(reply.access_token) : reject(new Error(reply.error ?? 'Access was not given.'))),
        error_callback: (error) => reject(new Error(error.message ?? 'The Google window was closed.')),
      })
      .requestAccessToken();
  });
}

/** Event ids allow only a-v and 0-9, so the item's id is written in hex. */
export const eventId = (prefix, id) =>
  `gv${prefix}${[...new TextEncoder().encode(id)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;

/** The events the calendar should hold right now. */
export function eventsFor(game, timeZone, now = new Date()) {
  const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const popup = { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] };
  const habits = game.habits.map((h) => {
    const time = isTime(h.remindAt) ? h.remindAt : '20:00';
    const off = h.offDays ?? [];
    let first = h.created;
    while (off.includes(weekday(first))) first = addDays(first, 1);
    const at = { dateTime: `${first}T${time}:00`, timeZone };
    const days = BYDAY.filter((_, i) => !off.includes(i));
    return {
      id: eventId('h', h.id),
      summary: `${h.icon} ${h.name}${h.cue ? ` (${h.cue})` : ''}`,
      start: at,
      end: at,
      recurrence: [off.length ? `RRULE:FREQ=WEEKLY;BYDAY=${days.join(',')}` : 'RRULE:FREQ=DAILY'],
      reminders: popup,
    };
  });
  // Open actions of this week that have a time, on the day they are due.
  const today = dayOf(now);
  const actions = (game.plans?.[weekStart(today)] ?? [])
    .filter((i) => isTime(i.time) && !isItemDone(game, i))
    .map((i) => {
      const at = { dateTime: `${i.day > today ? i.day : today}T${i.time}:00`, timeZone };
      return { id: eventId('a', i.id), summary: `🎯 ${i.title}`, start: at, end: at, recurrence: [], reminders: popup };
    });
  const bosses = game.bosses.filter(isActive).map((b) => ({
    id: eventId('b', b.id),
    summary: `🐉 Deadline: ${b.name}`,
    start: { date: b.deadline },
    end: { date: addDays(b.deadline, 1) },
    recurrence: [],
    // 900 minutes before midnight is 09:00 the day before.
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 900 }] },
  }));
  const planning = [];
  if (game.goals?.length) {
    // The Sunday of the week the first goal was made.
    const at = { dateTime: `${addDays(weekStart(game.goals[0].created), 6)}T18:00:00`, timeZone };
    planning.push({
      id: eventId('p', 'week'),
      summary: '🗓️ Plan your week',
      start: at,
      end: at,
      recurrence: ['RRULE:FREQ=WEEKLY'],
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] },
    });
  }
  return [...habits, ...actions, ...bosses, ...planning].map((e) => ({ ...e, status: 'confirmed', extendedProperties: TAG }));
}

async function call(token, path, method = 'GET', body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (response.ok) return data;
  const error = new Error(data?.error?.message ?? `Google Calendar error ${response.status}`);
  error.status = response.status;
  throw error;
}

const missing = (error) => error.status === 404 || error.status === 410;

async function ensureCalendar(token, calendarId, timeZone) {
  if (calendarId) {
    try {
      await call(token, `/calendars/${encodeURIComponent(calendarId)}`);
      return calendarId;
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }
  return (await call(token, '/calendars', 'POST', { summary: 'Goal Village', timeZone })).id;
}

/**
 * Makes the calendar match the village. Returns the number of events written.
 * onCalendar is told the calendar's id as soon as it is known, so a later
 * failure cannot leave a second calendar behind.
 */
export async function updateCalendar(game, onCalendar) {
  const token = await getToken();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const calendarId = await ensureCalendar(token, game.calendarId, timeZone);
  onCalendar(calendarId);
  const base = `/calendars/${encodeURIComponent(calendarId)}/events`;
  const events = eventsFor(game, timeZone);
  for (const event of events) {
    try {
      await call(token, `${base}/${event.id}`, 'PUT', event);
    } catch (error) {
      if (!missing(error)) throw error;
      await call(token, base, 'POST', event);
    }
  }
  // Remove what was deleted or defeated since the last update.
  const wanted = new Set(events.map((e) => e.id));
  const old = await call(token, `${base}?maxResults=2500&privateExtendedProperty=app%3Dgoal-village`);
  for (const event of old.items ?? []) {
    if (!wanted.has(event.id)) await call(token, `${base}/${event.id}`, 'DELETE');
  }
  return events.length;
}
