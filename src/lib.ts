export type Heaviness = 'light' | 'steady' | 'heavy';
export type ThemeName = 'ember' | 'moss' | 'dusk' | 'linen';

export interface Task {
  id: string;
  title: string;
  /** ISO date (yyyy-mm-dd) the task belongs to. For a flexible task
   *  originally planned for today this stays "today" even when the
   *  redistribution engine displays it on a later day. */
  date: string;
  time?: string; // "HH:MM" 24h
  durationMin: number;
  heaviness: Heaviness;
  /** Fixed / stays-put tasks are never redistributed. */
  fixed: boolean;
  done: boolean;
}

export interface Settings {
  name: string;
  theme: ThemeName;
  morningReminder: boolean;
  eveningReminder: boolean;
}

export interface AppState {
  tasks: Task[];
  /** date -> capacity % the user checked in with */
  checkins: Record<string, number>;
  energy: number;
  settings: Settings;
}

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

/* ---------- dates ---------- */

export const iso = (d: Date): string => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
export const todayIso = () => iso(new Date());
export const addDays = (base: string, n: number): string => {
  const d = new Date(base + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const parseIso = (s: string) => new Date(s + 'T12:00:00');
export const weekdayShort = (s: string) =>
  parseIso(s).toLocaleDateString('en-GB', { weekday: 'short' });
export const weekdayLong = (s: string) =>
  parseIso(s).toLocaleDateString('en-GB', { weekday: 'long' });
export const dayNum = (s: string) => parseIso(s).getDate();
export const monthDay = (s: string) =>
  parseIso(s).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });

export function fmtTime(t?: string): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
}
export function fmtDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
export function fmtHours(min: number): string {
  const h = min / 60;
  return `${h % 1 === 0 ? h.toFixed(0) : h.toFixed(1)} h`;
}

/* ---------- seed ---------- */

function seedCheckins(today: string): Record<string, number> {
  const out: Record<string, number> = {};
  // Deterministic, lived-in history: Mondays run low, Saturdays fullest,
  // a few days missing entirely. Identical on every first load.
  const baseByDow = [68, 32, 45, 52, 55, 60, 72]; // Sun..Sat
  for (let i = 35; i >= 1; i--) {
    const d = addDays(today, -i);
    const seedNum = [...d].reduce((a, c) => a + c.charCodeAt(0) * 7, 0);
    const drift = ((seedNum * 9301 + 49297) % 233280) / 233280; // 0..1
    if (drift > 0.9) continue; // no check-in that day
    const dow = parseIso(d).getDay();
    const v = Math.max(10, Math.min(95, Math.round(baseByDow[dow] + (drift - 0.45) * 44)));
    out[d] = Math.round(v / 5) * 5;
  }
  return out;
}

export function seedState(): AppState {
  const t = todayIso();
  const mk = (
    title: string,
    offset: number,
    time: string | undefined,
    durationMin: number,
    heaviness: Heaviness,
    fixed: boolean,
  ): Task => ({ id: uid(), title, date: addDays(t, offset), time, durationMin, heaviness, fixed, done: false });

  const tasks: Task[] = [
    // Today — the proposal is fixed; lunch and the call are timed but
    // light, so they stay on a normal day and only move on a very low one
    mk('Send the proposal', 0, '09:00', 45, 'steady', true),
    mk('Lunch with Maya', 0, '13:00', 60, 'light', false),
    mk('Call mum', 0, '19:00', 10, 'light', false),
    // Today — flexible, these redistribute with capacity
    mk('Deep clean the kitchen', 0, undefined, 45, 'heavy', false),
    mk('Reply to emails', 0, undefined, 20, 'steady', false),
    mk('Leg day', 0, undefined, 45, 'heavy', false),
    mk('Plan the trip', 0, undefined, 30, 'steady', false),
    mk('Edit the video', 0, undefined, 60, 'heavy', false),
    // Coming days
    mk('Yoga', 1, '10:00', 45, 'light', false),
    mk('Pay rent', 1, undefined, 5, 'light', false),
    mk('Client call', 2, '11:00', 30, 'steady', true),
    mk('Groceries', 2, '18:00', 40, 'steady', false),
    mk('Finish deck', 3, '10:00', 90, 'heavy', true),
    mk('Read 20 pages', 4, '21:00', 25, 'light', false),
  ];

  return {
    tasks,
    checkins: { ...seedCheckins(t), [t]: 60 },
    energy: 60,
    settings: { name: '', theme: 'ember', morningReminder: true, eveningReminder: false },
  };
}

/* ---------- redistribution engine ----------
 *
 * The heart of Energy. Fixed tasks always stay. Flexible tasks planned
 * for today are kept only while they fit inside today's flexible budget;
 * the rest are spread over the next four days, heaviest first, always
 * landing on whichever of those days is currently lightest.
 *
 * Budget: the first ~55% of capacity is spoken for by the fixed shape
 * of the day (meals, calls, commitments). Above that, flexible room
 * grows on a gentle curve:
 *
 *     budget = ((energy - 55) / 45)^1.2 * totalFlexibleMinutes
 *
 * With the seeded day (200 untimed flexible minutes, lightest 20 min;
 * timed light things hold unless energy < 30%):
 *   15% -> even lunch and the call move; only the fixed proposal stays
 *   50% / 60% -> budget 0 / ~14 min -> all 5 untimed flexible move,
 *                      today keeps its 3 timed things (1.9 h)
 *   70% -> ~54 min  -> keeps Reply to emails + Plan the trip (moved: 3)
 *   80% -> ~98 min  -> keeps 3 flexible (moved: 2)
 *   90% -> ~148 min -> keeps 4 flexible (moved: 1)
 *  100% -> 200 min  -> everything stays (moved: 0)
 *
 * Kept tasks are chosen lightest-first so a small budget still fits
 * something kind; deferred tasks are placed heaviest-first so the big
 * things get first pick of the emptiest day.
 */

export interface PlacedTask {
  task: Task;
  /** date it is displayed on */
  displayDate: string;
  movedFromToday: boolean;
}

const heavinessWeight: Record<Heaviness, number> = { light: 1, steady: 2, heavy: 3 };

export function flexibleBudget(energy: number, totalFlexibleMin: number): number {
  if (energy <= 55) return 0;
  return Math.pow((energy - 55) / 45, 1.2) * totalFlexibleMin;
}

export function redistribute(tasks: Task[], energy: number, today: string): PlacedTask[] {
  const placed: PlacedTask[] = [];
  const flexibleToday: Task[] = [];

  for (const task of tasks) {
    // Timed, light things (lunch, a call) hold their place on a normal
    // day; only a very low battery (<30%) moves even those. Fixed and
    // done tasks never move.
    const timedLightHolds =
      task.date === today && !task.fixed && !task.done && task.time && task.heaviness === 'light' && energy >= 30;
    if (task.date === today && !task.fixed && !task.done && !timedLightHolds) {
      flexibleToday.push(task);
    } else {
      placed.push({ task, displayDate: task.date, movedFromToday: false });
    }
  }

  const totalFlexible = flexibleToday.reduce((a, t) => a + t.durationMin, 0);
  let budget = flexibleBudget(energy, totalFlexible);

  // Keep lightest first while they fit.
  const keepOrder = [...flexibleToday].sort(
    (a, b) =>
      heavinessWeight[a.heaviness] - heavinessWeight[b.heaviness] ||
      a.durationMin - b.durationMin,
  );
  const deferred: Task[] = [];
  for (const task of keepOrder) {
    if (task.durationMin <= budget) {
      budget -= task.durationMin;
      placed.push({ task, displayDate: today, movedFromToday: false });
    } else {
      deferred.push(task);
    }
  }

  // Spread deferred over the next 4 days, heaviest/longest first,
  // each onto the currently lightest day (existing load included).
  const targetDays = [1, 2, 3, 4].map((n) => addDays(today, n));
  const load = new Map<string, number>(targetDays.map((d) => [d, 0]));
  for (const p of placed) {
    if (load.has(p.displayDate) && !p.task.done) {
      load.set(p.displayDate, (load.get(p.displayDate) ?? 0) + p.task.durationMin);
    }
  }
  const placeOrder = [...deferred].sort(
    (a, b) =>
      heavinessWeight[b.heaviness] - heavinessWeight[a.heaviness] ||
      b.durationMin - a.durationMin,
  );
  for (const task of placeOrder) {
    let best = targetDays[0];
    for (const d of targetDays) {
      if ((load.get(d) ?? 0) < (load.get(best) ?? 0)) best = d;
    }
    load.set(best, (load.get(best) ?? 0) + task.durationMin);
    placed.push({ task, displayDate: best, movedFromToday: true });
  }

  return placed;
}

export const sortForDay = (a: PlacedTask, b: PlacedTask): number => {
  if (a.task.done !== b.task.done) return a.task.done ? 1 : -1;
  const ta = a.task.time ?? '99:99';
  const tb = b.task.time ?? '99:99';
  if (ta !== tb) return ta < tb ? -1 : 1;
  return heavinessWeight[b.task.heaviness] - heavinessWeight[a.task.heaviness];
};

/* ---------- energy accent + phrases ---------- */

const ACCENT_STOPS: Array<[number, [number, number, number]]> = [
  [0, [183, 166, 232]], // lavender
  [20, [183, 166, 232]],
  [50, [242, 166, 90]], // peach
  [60, [240, 138, 60]], // orange
  [100, [245, 197, 66]], // gold
];

export function accentForEnergy(energy: number): string {
  for (let i = 1; i < ACCENT_STOPS.length; i++) {
    const [e1, c1] = ACCENT_STOPS[i];
    if (energy <= e1) {
      const [e0, c0] = ACCENT_STOPS[i - 1];
      const f = e1 === e0 ? 0 : (energy - e0) / (e1 - e0);
      const mix = c0.map((v, k) => Math.round(v + (c1[k] - v) * f));
      return `rgb(${mix[0]}, ${mix[1]}, ${mix[2]})`;
    }
  }
  return 'rgb(245, 197, 66)';
}

export function energyPhrase(energy: number): string {
  if (energy <= 20) return 'Low is a perfectly good amount.';
  if (energy <= 40) return 'A gentle day, then.';
  if (energy <= 55) return 'Half a day is still a day.';
  if (energy <= 75) return 'A steady day.';
  if (energy < 100) return 'Plenty in the tank.';
  return 'Full battery. Lovely.';
}

/* ---------- natural-language quick add ---------- */

export interface ParsedTask {
  title: string;
  date: string;
  time?: string;
  durationMin: number;
  heaviness: Heaviness;
  fixed: boolean;
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
  sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6,
};

export function parseQuickAdd(raw: string, today: string): ParsedTask | null {
  let text = ` ${raw.trim()} `;
  if (!text.trim()) return null;
  let date = today;
  let time: string | undefined;
  let durationMin = 30;
  let heaviness: Heaviness = 'steady';
  let fixed = false;

  const strip = (re: RegExp) => { text = text.replace(re, ' '); };

  // relative days
  if (/\btomorrow\b/i.test(text)) { date = addDays(today, 1); strip(/\btomorrow\b/i); }
  else if (/\btoday\b/i.test(text)) { strip(/\btoday\b/i); }
  else {
    const m = text.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)\b/i);
    if (m) {
      const target = WEEKDAYS[m[1].toLowerCase()];
      const cur = parseIso(today).getDay();
      let delta = (target - cur + 7) % 7;
      if (delta === 0) delta = 7; // "thursday" on a Thursday means next week
      date = addDays(today, delta);
      strip(new RegExp(`\\b${m[1]}\\b`, 'i'));
    }
  }

  // duration first, so "1h" isn't mistaken for a time
  const dur = text.match(/\b(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b/i)
    ?? text.match(/\b(\d+)\s*(m|min|mins|minute|minutes)\b/i);
  if (dur) {
    const n = parseFloat(dur[1]);
    durationMin = /h/i.test(dur[2]) ? Math.round(n * 60) : Math.round(n);
    strip(new RegExp(dur[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  }

  // time: 3pm, 3:30pm, 15:00, 7am
  const tm = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i)
    ?? text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (tm) {
    let h = parseInt(tm[1], 10);
    const min = tm[2] ? parseInt(tm[2], 10) : 0;
    const ap = tm[3]?.toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    fixed = true; // a stated time means it stays put
    strip(new RegExp(tm[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  }

  if (/\bheavy\b/i.test(text)) { heaviness = 'heavy'; strip(/\bheavy\b/i); }
  else if (/\blight\b/i.test(text)) { heaviness = 'light'; strip(/\blight\b/i); }
  if (/\b(fixed|stays put|must)\b/i.test(text)) { fixed = true; strip(/\b(fixed|stays put|must)\b/i); }

  const title = text.replace(/\s+/g, ' ').trim().replace(/^[-–—:,]+|[-–—:,]+$/g, '').trim();
  if (!title) return null;
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    date, time, durationMin: Math.max(5, durationMin), heaviness, fixed,
  };
}
