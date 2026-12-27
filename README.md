# Energy

An energy-aware, anti-hustle day planner. Instead of asking *"what must I
crush today?"*, Energy asks *"how much have you got today?"* — you set your
capacity as a battery percentage, and flexible tasks quietly redistribute
themselves across the coming days. Fixed commitments stay put. Low days are
treated as perfectly good days: no streaks, no shaming, no red badges.

## Features

- **Today** — a time-of-day greeting and a big battery slider (click, drag,
  arrow keys, or the 15 / 50 / 100 presets). The accent colour shifts with
  capacity: lavender when low, peach at half, orange when steady, gold when
  full. Today's list shows effort rings (ring thickness = heaviness) and
  effort dots; the **Moved for you** card shows what was spread over the
  week, with day chips. At 100% it celebrates: *"Nothing moved. It's all
  yours today."*
- **Natural-language quick add** — type `dentist thursday 3pm`,
  `water plants 10 min light`, `finish report 1.5 hours heavy`. Weekdays,
  times, durations and heaviness keywords are parsed out of the title.
  **Empty my head** takes a one-per-line brain dump and sorts every line.
- **Week** — seven day columns from today (Earlier / Later to browse).
  Solid cards are fixed ("stays put"), dark cards are normal future tasks,
  accent-outlined cards were moved from today. Drag cards between days
  (with Undo), or use each column's Add button.
- **Rest** — a 1 / 3 / 5 minute breathing orb: 4s in, 2s hold, 4s out,
  with a calm countdown. Nothing to fix, nothing to finish.
- **Patterns** — a five-week capacity heatmap, average capacity by weekday,
  and gentle computed insights ("Wednesdays run lowest — so we plan them
  lighter"). Patterns, not pressure.
- **You** — your name (for the greeting), four themes (Ember, Moss, Dusk,
  Linen) applied instantly via CSS variables, reminder toggles, and your
  data: export/import JSON, or clear everything (with Undo).
- **Task editing** — click any task: title, day (today + 13 days), optional
  time, duration and heaviness pills, a "Keep it on this day" fixed toggle,
  delete with Undo.
- **Members metric** — the top bar shows how many people have connected
  to Energy, with a live pulse dot and count-up animation. It polls every
  30 seconds, so the number updates while the page is open. Counting uses
  a free public counter (Abacus); a browser counts once on its first
  visit, then only reads. No personal data is sent.
- **Private by design** — your tasks live in `localStorage` on this
  device. No account, no sync; only the anonymous member count above is
  shared. Demo data is seeded relative to today on first load.

## Use cases

- **Variable-capacity days** — chronic illness, caregiving, grief, a bad
  night's sleep, or just a slow Sunday: set 15% and watch the day shrink to
  only what truly must happen, without deleting anything.
- **Knowledge workers** who over-plan: the flexible backlog spreads itself
  over the next four days, balanced by load, instead of piling onto tomorrow.
- **Gentle weekly review** — Patterns shows which weekdays reliably run low,
  so future planning can respect that rhythm.

## Tech stack

- **Vite + React 19 + TypeScript** (strict)
- **lucide-react** for icons; the logo is a hand-drawn inline SVG
- Hand-written CSS design system (`src/styles.css`) — CSS variables drive
  the four themes and the energy-reactive accent; no CSS framework
- Hash routing (`#today #week #rest #patterns #you`), unknown hashes fall
  back to `#today`
- `localStorage` persistence; Google Fonts (Outfit) with `display=swap`
- Accessible: slider role with keyboard support, labelled toggles/switches,
  focus-visible rings, `prefers-reduced-motion` respected

## Run / build

```bash
npm install
npm run dev       # local dev server
npm run build     # type-check (tsc) + production build into dist/
npm run preview   # serve the production build
```

## Data model

Everything is one object in `localStorage` under `energy-state-v1`:

```ts
interface Task {
  id: string;
  title: string;
  date: string;            // ISO yyyy-mm-dd the task belongs to
  time?: string;           // "HH:MM" 24h
  durationMin: number;
  heaviness: 'light' | 'steady' | 'heavy';
  fixed: boolean;          // fixed tasks are never redistributed
  done: boolean;
}

interface AppState {
  tasks: Task[];
  checkins: Record<string, number>;  // date -> capacity % checked in
  energy: number;                    // today's capacity 0-100
  settings: {
    name: string;
    theme: 'ember' | 'moss' | 'dusk' | 'linen';
    morningReminder: boolean;
    eveningReminder: boolean;
  };
}
```

A flexible task planned for today keeps `date = today` in storage even when
the engine displays it on a later day — redistribution is a *view*
computation, recomputed live whenever energy changes, never a destructive
edit. Dragging a card in Week, or changing its day in the editor, is what
actually re-homes a task.

## Redistribution logic

The core algorithm (`redistribute` in `src/lib.ts`) is deterministic:

1. **Fixed and done tasks always stay.** Only flexible, unfinished tasks
   planned for today are candidates to move.
2. **Flexible budget.** The first ~55% of capacity is spoken for by the
   fixed shape of the day (meals, calls, commitments). Above that, room
   for flexible work grows on a gentle curve:

   ```
   budget = ((energy - 55) / 45)^1.2 × totalFlexibleMinutes   (0 below 55%)
   ```

3. **Keep lightest first** while tasks fit the budget, so a small budget
   still holds something kind.
4. **Spread the rest over the next four days, heaviest/longest first,**
   each landing on whichever of those days is currently lightest
   (existing load included) — so moved work balances instead of stacking
   on tomorrow.

With the seeded day (3 fixed things, 1.9 h; 5 flexible things, 200 min):

| Energy | Budget | Today | Moved |
|-------:|-------:|------:|------:|
| 15% | 0 min | 3 things · 1.9 h | 5 |
| 50% | 0 min | 3 things · 1.9 h | 5 |
| 60% | ~14 min | 3 things · 1.9 h | 5 |
| 70% | ~54 min | 5 things · 2.8 h | 3 |
| 80% | ~99 min | 6 things · 3.5 h | 2 |
| 90% | ~148 min | 7 things · 4.3 h | 1 |
| 100% | 200 min | 8 things · 5.3 h | 0 |

## Project layout

```
index.html          title, favicon (inline SVG), font
src/main.tsx        entry point
src/App.tsx         shell + Today / Week / Rest / Patterns / You screens,
                    modals, toasts
src/lib.ts          types, seed data, redistribution engine, accent/phrase
                    mapping, natural-language parser
src/styles.css      design system, themes, motion, responsive rules
```
