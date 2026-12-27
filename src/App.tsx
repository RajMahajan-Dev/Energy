import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell, CalendarDays, Check, ChevronLeft, ChevronRight, Download, Feather,
  Heart, Leaf, Moon, Palette, Plus, Sparkles, Sun, Trash2, Upload, Waves, X,
} from 'lucide-react';
import {
  AppState, Heaviness, PlacedTask, Task, ThemeName, accentForEnergy, addDays,
  dayNum, energyPhrase, fmtDuration, fmtHours, fmtTime, monthDay, parseIso,
  parseQuickAdd, redistribute, seedState, sortForDay, todayIso, uid,
  weekdayLong, weekdayShort,
} from './lib';

const STORAGE_KEY = 'energy-state-v1';
const ROUTES = ['today', 'week', 'rest', 'patterns', 'you'] as const;
type Route = (typeof ROUTES)[number];

function routeFromHash(): Route {
  const h = window.location.hash.replace('#', '') as Route;
  return ROUTES.includes(h) ? h : 'today';
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (Array.isArray(parsed.tasks) && parsed.settings && typeof parsed.energy === 'number') {
        return parsed;
      }
    }
  } catch { /* fall through to seed */ }
  return seedState();
}

interface Toast { id: number; message: string; undo?: () => void }

const THEME_ACCENTS: Record<Exclude<ThemeName, 'ember'>, string> = {
  moss: '#A8C256', dusk: '#B7A6E8', linen: '#C0562F',
};

export default function App() {
  const [state, setState] = useState<AppState>(loadState);
  const [route, setRoute] = useState<Route>(routeFromHash);
  const [toast, setToast] = useState<Toast | null>(null);
  const [editing, setEditing] = useState<{ task: Task; isNew: boolean } | null>(null);
  const [emptyHeadOpen, setEmptyHeadOpen] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);
  const today = todayIso();

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* storage full/blocked */ }
  }, [state]);

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', onHash);
    if (!ROUTES.includes(window.location.hash.replace('#', '') as Route)) {
      history.replaceState(null, '', '#today');
    }
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
  }, [state.settings.theme]);

  const showToast = (message: string, undo?: () => void) => {
    window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, undo });
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  };

  const placed = useMemo(
    () => redistribute(state.tasks, state.energy, today),
    [state.tasks, state.energy, today],
  );

  const accent = state.settings.theme === 'ember'
    ? accentForEnergy(state.energy)
    : THEME_ACCENTS[state.settings.theme];

  const setEnergy = (energy: number) => {
    const e = Math.max(0, Math.min(100, Math.round(energy)));
    setState((s) => ({ ...s, energy: e, checkins: { ...s.checkins, [today]: e } }));
  };

  const toggleDone = (id: string) =>
    setState((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) }));

  const openNew = (date: string) =>
    setEditing({
      isNew: true,
      task: { id: uid(), title: '', date, durationMin: 30, heaviness: 'steady', fixed: false, done: false },
    });

  const saveTask = (task: Task, isNew: boolean) => {
    setState((s) => ({
      ...s,
      tasks: isNew ? [...s.tasks, task] : s.tasks.map((t) => (t.id === task.id ? task : t)),
    }));
    setEditing(null);
    if (isNew) showToast(`Added to ${task.date === today ? 'today' : weekdayLong(task.date)}.`);
  };

  const deleteTask = (id: string) => {
    const snapshot = state.tasks;
    setState((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) }));
    setEditing(null);
    showToast('Deleted.', () => setState((s) => ({ ...s, tasks: snapshot })));
  };

  const moveTaskToDay = (id: string, date: string) => {
    const snapshot = state.tasks;
    setState((s) => ({
      ...s,
      tasks: s.tasks.map((t) =>
        t.id === id ? { ...t, date, fixed: date === today ? true : t.fixed } : t),
    }));
    showToast(
      `Moved to ${date === today ? 'today' : weekdayLong(date)}.`,
      () => setState((s) => ({ ...s, tasks: snapshot })),
    );
  };

  const addParsed = (raw: string): boolean => {
    const parsed = parseQuickAdd(raw, today);
    if (!parsed) return false;
    const task: Task = { id: uid(), done: false, ...parsed };
    setState((s) => ({ ...s, tasks: [...s.tasks, task] }));
    showToast(
      `Added “${task.title}” to ${task.date === today ? 'today' : `${weekdayLong(task.date)} ${monthDay(task.date)}`}${task.time ? ` at ${fmtTime(task.time)}` : ''}.`,
    );
    return true;
  };

  const addMany = (lines: string[]) => {
    const tasks: Task[] = [];
    for (const line of lines) {
      const parsed = parseQuickAdd(line, today);
      if (parsed) tasks.push({ id: uid(), done: false, ...parsed });
    }
    if (tasks.length) setState((s) => ({ ...s, tasks: [...s.tasks, ...tasks] }));
    setEmptyHeadOpen(false);
    showToast(tasks.length === 1 ? 'Sorted 1 thing for you.' : `Sorted ${tasks.length} things for you.`);
  };

  const headerDate = new Date().toLocaleDateString('en-GB', {
    weekday: 'long', month: 'long', day: 'numeric',
  });

  return (
    <div className="app" style={{ '--accent': accent } as React.CSSProperties}>
      <header className="topbar">
        <a className="logo" href="#today" aria-label="Energy — go to Today">
          <LogoMark />
          <span>Energy</span>
        </a>
        <nav className="pill-nav" aria-label="Main">
          {ROUTES.map((r) => (
            <a key={r} href={`#${r}`} className={route === r ? 'nav-link active' : 'nav-link'}
              aria-current={route === r ? 'page' : undefined}>
              {r.charAt(0).toUpperCase() + r.slice(1)}
            </a>
          ))}
        </nav>
        <div className="topbar-right">
          <MembersMetric />
          <div className="topbar-date">{headerDate}</div>
        </div>
      </header>

      <main className="content" key={route}>
        {route === 'today' && (
          <TodayScreen
            state={state} placed={placed} today={today}
            onEnergy={setEnergy} onToggle={toggleDone}
            onEdit={(task) => setEditing({ task, isNew: false })}
            onAdd={addParsed} onEmptyHead={() => setEmptyHeadOpen(true)}
          />
        )}
        {route === 'week' && (
          <WeekScreen
            placed={placed} today={today} onToggle={toggleDone}
            onEdit={(task) => setEditing({ task, isNew: false })}
            onAddDay={openNew} onMove={moveTaskToDay}
          />
        )}
        {route === 'rest' && <RestScreen />}
        {route === 'patterns' && <PatternsScreen state={state} today={today} />}
        {route === 'you' && (
          <YouScreen state={state} setState={setState} showToast={showToast} today={today} />
        )}
      </main>

      {editing && (
        <TaskModal
          key={editing.task.id}
          initial={editing.task} isNew={editing.isNew} today={today}
          onSave={(t) => saveTask(t, editing.isNew)}
          onDelete={() => deleteTask(editing.task.id)}
          onClose={() => setEditing(null)}
        />
      )}
      {emptyHeadOpen && (
        <EmptyHeadModal onSort={addMany} onClose={() => setEmptyHeadOpen(false)} />
      )}
      {toast && (
        <div className="toast" key={toast.id} role="status">
          <span>{toast.message}</span>
          {toast.undo && (
            <button className="toast-undo" onClick={() => { toast.undo?.(); setToast(null); }}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* Members metric: how many people have connected to Energy.
   No backend of our own — a free public counter (Abacus) holds one
   number. A browser counts once, on its first visit (localStorage
   flag), then only reads. Polls every 30s so the number updates live
   while the page is open. No personal data is sent. */
const MEMBERS_API = 'https://abacus.jasoncameron.dev';
const MEMBERS_NS = 'energy-rajmahajan-dev';
const MEMBERS_KEY = 'members';

function MembersMetric() {
  const [count, setCount] = useState<number | null>(() => {
    const last = Number(localStorage.getItem('energy-members-last'));
    return Number.isFinite(last) && last > 0 ? last : null;
  });
  const [shown, setShown] = useState(0);

  useEffect(() => {
    let alive = true;
    const fetchCount = async (firstVisit: boolean) => {
      try {
        const action = firstVisit ? 'hit' : 'get';
        const res = await fetch(`${MEMBERS_API}/${action}/${MEMBERS_NS}/${MEMBERS_KEY}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { value?: number };
        if (!alive || typeof data.value !== 'number') return;
        if (firstVisit) localStorage.setItem('energy-member-counted', '1');
        localStorage.setItem('energy-members-last', String(data.value));
        setCount(data.value);
      } catch { /* offline: keep showing the last known number */ }
    };
    fetchCount(!localStorage.getItem('energy-member-counted'));
    const timer = window.setInterval(() => fetchCount(false), 30000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);

  // Count-up animation whenever the number changes.
  useEffect(() => {
    if (count === null) return;
    const from = shown;
    if (from === count) return;
    const start = performance.now();
    const dur = 900;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(from + (count - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  if (count === null) return null;
  return (
    <div className="members-metric" title="People who have connected to Energy" aria-label={`${count} members connected to Energy`}>
      <span className="members-dot" aria-hidden="true" />
      <span className="members-count">{shown.toLocaleString('en-IN')}</span>
      <span className="members-label">{count === 1 ? 'member' : 'members'} connected</span>
    </div>
  );
}

function LogoMark() {
  return (
    <svg className="logo-mark" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="5" y="17" width="45" height="30" rx="9" fill="none" stroke="var(--accent)" strokeWidth="4" />
      <rect x="53" y="26" width="5" height="12" rx="2.5" fill="var(--accent)" />
      <path d="M9 39c6-7 11 3 17-4s11 3 20-4v10a6 6 0 0 1-6 6H15a6 6 0 0 1-6-6z" fill="var(--accent)" />
    </svg>
  );
}

/* ---------------- Today ---------------- */

function greeting(name: string): string {
  const h = new Date().getHours();
  const base = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name.trim() ? `${base}, ${name.trim()}.` : `${base}.`;
}

function TodayScreen(props: {
  state: AppState; placed: PlacedTask[]; today: string;
  onEnergy: (e: number) => void; onToggle: (id: string) => void;
  onEdit: (t: Task) => void; onAdd: (raw: string) => boolean; onEmptyHead: () => void;
}) {
  const { state, placed, today } = props;
  const [draft, setDraft] = useState('');

  const todayList = placed.filter((p) => p.displayDate === today).sort(sortForDay);
  const moved = placed.filter((p) => p.movedFromToday)
    .sort((a, b) => a.displayDate.localeCompare(b.displayDate) || sortForDay(a, b));
  const openToday = todayList.filter((p) => !p.task.done);
  const todayMinutes = openToday.reduce((a, p) => a + p.task.durationMin, 0);

  return (
    <section className="screen">
      <div className="today-head">
        <h1>{greeting(state.settings.name)}</h1>
        <EnergyCard energy={state.energy} onEnergy={props.onEnergy} />
      </div>

      <div className="today-grid">
        <div className="card stagger">
          <div className="card-label">
            Today · {weekdayLong(today)} {dayNum(today)}
          </div>
          <p className="card-summary">
            {openToday.length === 0
              ? 'Nothing left. The day is yours.'
              : `${openToday.length} ${openToday.length === 1 ? 'thing' : 'things'} · ${fmtHours(todayMinutes)}`}
          </p>
          <div className="task-list">
            {todayList.map((p, i) => (
              <TaskRow key={p.task.id} placed={p} index={i}
                onToggle={props.onToggle} onEdit={props.onEdit} />
            ))}
            {todayList.length === 0 && (
              <p className="empty-note">An empty day. That is allowed.</p>
            )}
          </div>
        </div>

        <div className="today-side">
          <div className="card stagger" style={{ animationDelay: '60ms' }}>
            <div className="card-label">Moved for you</div>
            {moved.length > 0 ? (
              <>
                <p className="card-summary">
                  {moved.length} {moved.length === 1 ? 'thing' : 'things'} · spread over the week
                </p>
                <div className="task-list">
                  {moved.map((p, i) => (
                    <div className="moved-row row-in" key={p.task.id}
                      style={{ animationDelay: `${i * 45}ms` }}>
                      <span className="day-chip">{weekdayShort(p.displayDate).toUpperCase()}</span>
                      <button className="row-main" onClick={() => props.onEdit(p.task)}
                        aria-label={`Edit ${p.task.title}`}>
                        <span className="task-title">{p.task.title}</span>
                        <span className="task-meta">
                          {fmtDuration(p.task.durationMin)} · {p.task.heaviness}
                        </span>
                      </button>
                      <span className="moved-from">moved from today</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="celebrate">
                <Sparkles size={18} aria-hidden /> Nothing moved. It&rsquo;s all yours today.
              </p>
            )}
          </div>

          <form
            className="card add-card stagger" style={{ animationDelay: '120ms' }}
            onSubmit={(e) => { e.preventDefault(); if (props.onAdd(draft)) setDraft(''); }}
          >
            <label className="card-label" htmlFor="quick-add">Add something</label>
            <input
              id="quick-add" className="text-input" value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={'Add anything… "dentist thursday 3pm"'}
              autoComplete="off"
            />
            <div className="add-actions">
              <button type="submit" className="btn btn-accent">
                <Plus size={16} aria-hidden /> Add
              </button>
              <button type="button" className="btn btn-ghost" onClick={props.onEmptyHead}>
                <Feather size={16} aria-hidden /> Empty my head
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}

function EnergyCard({ energy, onEnergy }: { energy: number; onEnergy: (e: number) => void }) {
  const trackRef = useRef<HTMLDivElement>(null);

  const setFromPointer = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    onEnergy(((clientX - rect.left) / rect.width) * 100);
  };

  return (
    <div className="card energy-card">
      <div className="energy-top">
        <div>
          <div className="card-label">How much have you got today?</div>
          <p className="energy-phrase">{energyPhrase(energy)}</p>
        </div>
        <div className="energy-pct" aria-hidden>{energy}%</div>
      </div>
      <div
        ref={trackRef}
        className="battery-slider"
        role="slider"
        tabIndex={0}
        aria-label="Today's energy"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={energy}
        aria-valuetext={`${energy} percent`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setFromPointer(e.clientX); }}
        onPointerMove={(e) => { if (e.buttons > 0) setFromPointer(e.clientX); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onEnergy(energy + 5); }
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); onEnergy(energy - 5); }
          if (e.key === 'Home') { e.preventDefault(); onEnergy(0); }
          if (e.key === 'End') { e.preventDefault(); onEnergy(100); }
        }}
      >
        <div className="battery-fill" style={{ width: `${energy}%` }}>
          <span className="battery-thumb" />
        </div>
        <span className="battery-nub" aria-hidden />
      </div>
      <div className="preset-row">
        {[{ v: 15, label: '15 low' }, { v: 50, label: '50 half' }, { v: 100, label: '100 full' }].map((p) => (
          <button key={p.v} type="button"
            className={energy === p.v ? 'preset pressed' : 'preset'}
            aria-pressed={energy === p.v}
            onClick={() => onEnergy(p.v)}>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const DOTS: Record<Heaviness, number> = { light: 1, steady: 2, heavy: 3 };

function DoneToggle({ task, onToggle }: { task: Task; onToggle: (id: string) => void }) {
  return (
    <button
      type="button"
      className={`done-toggle ring-${task.heaviness}${task.done ? ' done' : ''}`}
      aria-label={`${task.done ? 'Not done' : 'Done'}: ${task.title}`}
      aria-pressed={task.done}
      onClick={(e) => { e.stopPropagation(); onToggle(task.id); }}
    >
      {task.done && <Check size={15} strokeWidth={3.2} aria-hidden />}
    </button>
  );
}

function TaskRow({ placed, index, onToggle, onEdit }: {
  placed: PlacedTask; index: number;
  onToggle: (id: string) => void; onEdit: (t: Task) => void;
}) {
  const { task } = placed;
  return (
    <div className={`task-row row-in${task.done ? ' is-done' : ''}`}
      style={{ animationDelay: `${index * 45}ms` }}>
      <DoneToggle task={task} onToggle={onToggle} />
      <button className="row-main" onClick={() => onEdit(task)} aria-label={`Edit ${task.title}`}>
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          {task.time ? `${fmtTime(task.time)} · ` : ''}{fmtDuration(task.durationMin)}
        </span>
      </button>
      <span className="effort" aria-label={`${task.heaviness} effort`}>
        <span className="effort-dots" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={i < DOTS[task.heaviness] ? 'dot filled' : 'dot'} />
          ))}
        </span>
        <span className="effort-word">{task.heaviness}</span>
      </span>
    </div>
  );
}

/* ---------------- Week ---------------- */

function WeekScreen(props: {
  placed: PlacedTask[]; today: string;
  onToggle: (id: string) => void; onEdit: (t: Task) => void;
  onAddDay: (date: string) => void; onMove: (id: string, date: string) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(props.today, offset + i));

  return (
    <section className="screen">
      <div className="screen-head">
        <h1>The next seven days</h1>
        <div className="head-actions">
          {offset !== 0 && (
            <button className="btn btn-ghost" onClick={() => setOffset(0)}>This week</button>
          )}
          <button className="btn btn-ghost" onClick={() => setOffset(offset - 7)}>
            <ChevronLeft size={16} aria-hidden /> Earlier
          </button>
          <button className="btn btn-ghost" onClick={() => setOffset(offset + 7)}>
            Later <ChevronRight size={16} aria-hidden />
          </button>
        </div>
      </div>

      <div className="week-grid">
        {days.map((date, col) => {
          const list = props.placed.filter((p) => p.displayDate === date).sort(sortForDay);
          const isToday = date === props.today;
          return (
            <div key={date} className={`week-col stagger${overDay === date ? ' drop-over' : ''}`}
              style={{ animationDelay: `${col * 40}ms` }}
              onDragOver={(e) => { e.preventDefault(); setOverDay(date); }}
              onDragLeave={() => setOverDay((d) => (d === date ? null : d))}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/plain') || dragId;
                setOverDay(null); setDragId(null);
                if (id) props.onMove(id, date);
              }}>
              <div className={`week-col-head${isToday ? ' is-today' : ''}`}>
                {isToday ? 'Today' : weekdayShort(date)} <span>{dayNum(date)}</span>
              </div>
              <div className="week-cards">
                {list.map((p) => {
                  const kind = p.movedFromToday ? 'moved' : p.task.fixed ? 'fixed' : 'normal';
                  const meta = [
                    p.task.time ? fmtTime(p.task.time) : null,
                    fmtDuration(p.task.durationMin),
                    p.movedFromToday ? 'from today' : p.task.fixed ? 'stays put' : null,
                  ].filter(Boolean).join(', ');
                  return (
                    <div key={p.task.id}
                      className={`week-card kind-${kind}${p.task.done ? ' is-done' : ''}${dragId === p.task.id ? ' dragging' : ''}`}
                      draggable
                      onDragStart={(e) => {
                        setDragId(p.task.id);
                        e.dataTransfer.setData('text/plain', p.task.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => { setDragId(null); setOverDay(null); }}>
                      <DoneToggle task={p.task} onToggle={props.onToggle} />
                      <button className="row-main" onClick={() => props.onEdit(p.task)}
                        aria-label={`Edit ${p.task.title}`}>
                        <span className="task-title">{p.task.title}</span>
                        <span className="task-meta">{meta}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
              <button className="week-add" onClick={() => props.onAddDay(date)}
                aria-label={`Add a task on ${weekdayLong(date)} ${monthDay(date)}`}>
                <Plus size={15} aria-hidden /> Add
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------------- Rest ---------------- */

const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

function RestScreen() {
  const [minutes, setMinutes] = useState(3);
  const [remaining, setRemaining] = useState(3 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const iv = window.setInterval(() => {
      setRemaining((r) => {
        const next = r - 0.1;
        if (next <= 0) { setRunning(false); return 0; }
        return next;
      });
    }, 100);
    return () => window.clearInterval(iv);
  }, [running]);

  const choose = (m: number) => { setMinutes(m); setRemaining(m * 60); setRunning(false); };
  const toggle = () => {
    if (!running && remaining <= 0) setRemaining(minutes * 60);
    setRunning(!running);
  };

  const elapsed = minutes * 60 - remaining;
  const cycle = elapsed % 10; // 4 in, 2 hold, 4 out
  let scale = 1;
  let phase = 'Ready';
  if (running || elapsed > 0) {
    if (cycle < 4) { phase = 'In'; scale = 1 + 0.35 * easeInOut(cycle / 4); }
    else if (cycle < 6) { phase = 'Hold'; scale = 1.35; }
    else { phase = 'Out'; scale = 1.35 - 0.35 * easeInOut((cycle - 6) / 4); }
  }
  if (remaining <= 0) { phase = 'Done'; scale = 1; }

  const word = minutes === 1 ? 'One' : minutes === 3 ? 'Three' : 'Five';
  const secs = Math.ceil(remaining);
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  return (
    <section className="screen rest-screen">
      <div className="eyebrow">Rest</div>
      <h1>{word} quiet {minutes === 1 ? 'minute' : 'minutes'}.</h1>
      <p className="screen-sub">Nothing to fix, nothing to finish. Just follow the circle.</p>

      <div className="orb-wrap" aria-hidden>
        <div className={`orb${running ? ' running' : ''}`}
          style={{ transform: `scale(${scale.toFixed(3)})` }}>
          <span className="orb-label">{phase}</span>
        </div>
      </div>
      <div className="rest-clock" aria-live="off">{clock}</div>

      <div className="preset-row centred">
        {[1, 3, 5].map((m) => (
          <button key={m} type="button" className={minutes === m ? 'preset pressed' : 'preset'}
            aria-pressed={minutes === m} onClick={() => choose(m)}>
            {m} min
          </button>
        ))}
      </div>
      <button className="btn btn-accent btn-large" onClick={toggle}>
        {running ? 'Stop' : remaining > 0 && elapsed > 0 ? 'Keep going' : 'Start'}
      </button>
    </section>
  );
}

/* ---------------- Patterns ---------------- */

function PatternsScreen({ state, today }: { state: AppState; today: string }) {
  const checkins = { ...state.checkins, [today]: state.energy };

  // Five Sunday-start weeks ending with the current week.
  const dow = parseIso(today).getDay();
  const start = addDays(today, -dow - 28);
  const cells = Array.from({ length: 35 }, (_, i) => addDays(start, i));

  const heatClass = (v: number | undefined) => {
    if (v === undefined) return 'heat-0';
    if (v <= 20) return 'heat-1';
    if (v <= 40) return 'heat-2';
    if (v <= 60) return 'heat-3';
    if (v <= 80) return 'heat-4';
    return 'heat-5';
  };

  const weekdayOrder = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun
  const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const weekdayFull = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
  const averages = weekdayOrder.map((d) => {
    const vals = Object.entries(checkins)
      .filter(([date]) => date <= today && parseIso(date).getDay() === d)
      .map(([, v]) => v);
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
  });
  const fullest = averages.indexOf(Math.max(...averages));
  const lowest = averages.indexOf(Math.min(...averages));
  const last28 = Object.keys(checkins).filter(
    (d) => d <= today && d >= addDays(today, -27),
  ).length;

  return (
    <section className="screen">
      <h1>Your rhythm, lately.</h1>
      <p className="screen-sub">Patterns, not pressure. This is just what your days have looked like.</p>

      <div className="patterns-grid">
        <div className="card stagger">
          <div className="card-label"><CalendarDays size={14} aria-hidden /> Last five weeks</div>
          <div className="heatmap-head" aria-hidden>
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i}>{d}</span>)}
          </div>
          <div className="heatmap">
            {cells.map((date) => {
              const future = date > today;
              const v = future ? undefined : checkins[date];
              return (
                <span key={date}
                  className={`heat-cell ${heatClass(v)}${date === today ? ' is-today' : ''}`}
                  title={future || v === undefined ? `${monthDay(date)} · not set` : `${monthDay(date)} · ${v}%`} />
              );
            })}
          </div>
          <div className="heat-legend">
            <span>less</span>
            <span className="heat-cell heat-1" /><span className="heat-cell heat-2" />
            <span className="heat-cell heat-3" /><span className="heat-cell heat-4" />
            <span className="heat-cell heat-5" />
            <span>more</span>
          </div>
        </div>

        <div className="card stagger" style={{ animationDelay: '60ms' }}>
          <div className="card-label"><Waves size={14} aria-hidden /> By day of the week</div>
          <div className="bars">
            {weekdayNames.map((name, i) => (
              <div className="bar-row" key={name}>
                <span className="bar-name">{name}</span>
                <span className="bar-track">
                  <span className="bar-fill" style={{ width: `${averages[i]}%`, animationDelay: `${i * 60}ms` }} />
                </span>
                <span className="bar-value">{averages[i]}%</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card stagger" style={{ animationDelay: '120ms' }}>
          <div className="card-label"><Heart size={14} aria-hidden /> What we&rsquo;ve noticed</div>
          <ul className="insights">
            <li>
              <Sun size={17} aria-hidden />
              <span><strong>{weekdayFull[fullest]}</strong> tend to be your fullest days,
                around {averages[fullest]}%.</span>
            </li>
            <li>
              <Moon size={17} aria-hidden />
              <span><strong>{weekdayFull[lowest]}</strong> run lowest, near {averages[lowest]}% —
                so we plan them lighter.</span>
            </li>
            <li>
              <Leaf size={17} aria-hidden />
              <span>You&rsquo;ve checked in on <strong>{last28} of the last 28 days</strong>.
                No streak to protect — just a picture forming.</span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ---------------- You ---------------- */

const THEMES: Array<{ id: ThemeName; name: string; bg: string; card: string; accent: string }> = [
  { id: 'ember', name: 'Ember', bg: '#1E140D', card: '#2A1E14', accent: '#F08A3C' },
  { id: 'moss', name: 'Moss', bg: '#121A10', card: '#1C2A18', accent: '#A8C256' },
  { id: 'dusk', name: 'Dusk', bg: '#17141F', card: '#241E33', accent: '#B7A6E8' },
  { id: 'linen', name: 'Linen', bg: '#F3EAD9', card: '#FFF9EE', accent: '#C0562F' },
];

function YouScreen(props: {
  state: AppState;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
  showToast: (m: string, undo?: () => void) => void;
  today: string;
}) {
  const { state, setState } = props;
  const fileRef = useRef<HTMLInputElement>(null);
  const setSettings = (patch: Partial<AppState['settings']>) =>
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

  const exportData = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `energy-${props.today}.json`;
    a.click();
    URL.revokeObjectURL(url);
    props.showToast('Saved a copy of your Energy data.');
  };

  const importData = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as AppState;
      if (!Array.isArray(parsed.tasks) || !parsed.settings || typeof parsed.energy !== 'number'
        || !parsed.tasks.every((t) => t && typeof t.title === 'string' && typeof t.date === 'string')) {
        throw new Error('shape');
      }
      const snapshot = state;
      setState({ ...parsed, checkins: parsed.checkins ?? {} });
      props.showToast('Opened your copy. Welcome back.', () => setState(snapshot));
    } catch {
      props.showToast('That file doesn’t look like an Energy copy.');
    }
  };

  const clearAll = () => {
    const snapshot = state;
    setState((s) => ({
      ...s, tasks: [], checkins: { [props.today]: s.energy },
      settings: { ...s.settings, name: '' },
    }));
    props.showToast('Cleared everything. A blank, kind slate.', () => setState(snapshot));
  };

  return (
    <section className="screen you-screen">
      <h1>You</h1>

      <div className="card stagger">
        <label className="card-label" htmlFor="your-name">Your name</label>
        <input id="your-name" className="text-input" value={state.settings.name}
          placeholder="What should we call you?"
          onChange={(e) => setSettings({ name: e.target.value })} autoComplete="name" />
        <p className="hint">Only used for your greeting. It never leaves this device.</p>
      </div>

      <div className="card stagger" style={{ animationDelay: '60ms' }}>
        <div className="card-label"><Palette size={14} aria-hidden /> Theme</div>
        <div className="theme-grid">
          {THEMES.map((t) => {
            const selected = state.settings.theme === t.id;
            return (
              <button key={t.id} type="button" aria-pressed={selected}
                className={`theme-chip${selected ? ' selected' : ''}`}
                onClick={() => setSettings({ theme: t.id })}>
                <span className="theme-swatch" style={{ background: t.bg }} aria-hidden>
                  <span className="theme-swatch-card" style={{ background: t.card }} />
                  <span className="theme-swatch-dot" style={{ background: t.accent }} />
                </span>
                <span>{t.name}</span>
                {selected && <Check size={16} aria-hidden />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="card stagger" style={{ animationDelay: '120ms' }}>
        <div className="card-label"><Bell size={14} aria-hidden /> Reminders</div>
        <ToggleRow label="Morning check-in" hint="A gentle nudge to set today's battery."
          on={state.settings.morningReminder}
          onChange={(v) => setSettings({ morningReminder: v })} />
        <ToggleRow label="Evening wind-down" hint="Look at tomorrow, then put it down."
          on={state.settings.eveningReminder}
          onChange={(v) => setSettings({ eveningReminder: v })} />
      </div>

      <div className="card stagger" style={{ animationDelay: '180ms' }}>
        <div className="card-label">Your data</div>
        <div className="data-actions">
          <button className="btn btn-ghost" onClick={exportData}>
            <Download size={16} aria-hidden /> Save a copy
          </button>
          <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
            <Upload size={16} aria-hidden /> Open a copy
          </button>
          <button className="btn btn-danger" onClick={clearAll}>
            <Trash2 size={16} aria-hidden /> Clear everything
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden
            aria-label="Open an Energy data file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importData(f);
              e.target.value = '';
            }} />
        </div>
      </div>

      <p className="you-footer">Your tasks stay on this device. No account, no sync — only an anonymous member count is shared.</p>
    </section>
  );
}

function ToggleRow({ label, hint, on, onChange }: {
  label: string; hint: string; on: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <div className="toggle-row">
      <div>
        <div className="toggle-label">{label}</div>
        <div className="hint">{hint}</div>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label}
        className={`switch${on ? ' on' : ''}`} onClick={() => onChange(!on)}>
        <span className="switch-knob" />
      </button>
    </div>
  );
}

/* ---------------- Modals ---------------- */

function ModalShell({ title, onClose, children }: {
  title: string; onClose: () => void; children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={19} aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const DURATIONS = [5, 10, 20, 30, 45, 60, 90, 120];

function TaskModal({ initial, isNew, today, onSave, onDelete, onClose }: {
  initial: Task; isNew: boolean; today: string;
  onSave: (t: Task) => void; onDelete: () => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState<Task>(initial);
  const patch = (p: Partial<Task>) => setDraft((d) => ({ ...d, ...p }));
  const dayOptions = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  if (!dayOptions.includes(draft.date)) dayOptions.push(draft.date);

  return (
    <ModalShell title={isNew ? 'Add something' : 'Edit task'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (draft.title.trim()) onSave({ ...draft, title: draft.title.trim() }); }}>
        <label className="field-label" htmlFor="task-title">What is it?</label>
        <input id="task-title" className="text-input" value={draft.title} autoFocus
          placeholder="Something kind and doable"
          onChange={(e) => patch({ title: e.target.value })} />

        <div className="field-grid">
          <div>
            <label className="field-label" htmlFor="task-day">Day</label>
            <select id="task-day" className="text-input" value={draft.date}
              onChange={(e) => patch({ date: e.target.value })}>
              {dayOptions.map((d) => (
                <option key={d} value={d}>
                  {d === today ? 'Today' : weekdayLong(d)} · {monthDay(d)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="task-time">Time (optional)</label>
            <input id="task-time" type="time" className="text-input" value={draft.time ?? ''}
              onChange={(e) => patch({ time: e.target.value || undefined })} />
          </div>
        </div>

        <div className="field-label">How much does it take?</div>
        <div className="pill-row">
          {DURATIONS.map((m) => (
            <button key={m} type="button" aria-pressed={draft.durationMin === m}
              className={draft.durationMin === m ? 'preset pressed' : 'preset'}
              onClick={() => patch({ durationMin: m })}>
              {m < 60 ? `${m} min` : fmtDuration(m)}
            </button>
          ))}
        </div>

        <div className="field-label">How heavy does it feel?</div>
        <div className="pill-row">
          {(['light', 'steady', 'heavy'] as Heaviness[]).map((h) => (
            <button key={h} type="button" aria-pressed={draft.heaviness === h}
              className={draft.heaviness === h ? 'preset pressed' : 'preset'}
              onClick={() => patch({ heaviness: h })}>
              {h.charAt(0).toUpperCase() + h.slice(1)}
            </button>
          ))}
        </div>

        <ToggleRow label="Keep it on this day"
          hint="Fixed things stay put, whatever your battery says."
          on={draft.fixed} onChange={(v) => patch({ fixed: v })} />

        <div className="modal-footer">
          {!isNew
            ? <button type="button" className="btn btn-danger-text" onClick={onDelete}>
                <Trash2 size={15} aria-hidden /> Delete
              </button>
            : <span />}
          <div className="modal-footer-right">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-accent" disabled={!draft.title.trim()}>Save</button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

function EmptyHeadModal({ onSort, onClose }: {
  onSort: (lines: string[]) => void; onClose: () => void;
}) {
  const [text, setText] = useState('');
  return (
    <ModalShell title="Empty your head" onClose={onClose}>
      <p className="hint modal-hint">
        One thing per line. Add a day, time or length if you like —
        &ldquo;dentist thursday 3pm&rdquo;, &ldquo;water plants 10 min&rdquo; — we&rsquo;ll sort the rest.
      </p>
      <textarea className="text-input brain-dump" value={text} autoFocus rows={7}
        placeholder={'Call the bank\nBook train tickets friday\nStretch 10 min light'}
        onChange={(e) => setText(e.target.value)} aria-label="Brain dump, one thing per line" />
      <div className="modal-footer">
        <span />
        <div className="modal-footer-right">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-accent"
            disabled={!text.trim()}
            onClick={() => onSort(text.split('\n').filter((l) => l.trim()))}>
            Sort it
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
