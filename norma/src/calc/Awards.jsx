// Нагороди: картка у «Статистиці» і сповіщення, коли щойно отримано нову. Перелік і умови — awards() у model.js.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fmt } from '../util.js';
import { confetti, PRIDE_COLORS } from './fx.js';
import { awards } from './model.js';
import { CardHead, toast } from './ui.jsx';

export function Awards({ days, goal }) {
  const list = useMemo(() => awards(days, goal), [days, goal]);
  const [open, setOpen] = useState(null);
  const got = list.filter((a) => a.done).length;
  // без вибору підказуємо найближчу з ще не отриманих
  const sel = list.find((a) => a.id === open) || [...list].filter((a) => !a.done).sort((a, b) => b.value / b.need - a.value / a.need)[0];
  return (
    <section class="card awards">
      <CardHead icon="trophy" tone="good" title="Нагороди" aside={`${got} з ${list.length}`} />
      <div class="aw-grid">
        {list.map((a) => (
          <button
            key={a.id}
            class={`aw ${a.done ? 'done' : ''} ${sel?.id === a.id ? 'on' : ''}`}
            aria-pressed={sel?.id === a.id}
            aria-label={`${a.title}: ${a.text}. ${a.done ? 'Отримано' : `${fmt(a.value, 0)} з ${fmt(a.need, 0)}${a.unit}`}`}
            onClick={() => setOpen(a.id)}
          >
            <span class="aw-ico" aria-hidden="true">
              {a.icon}
            </span>
            <span class="aw-title">{a.title}</span>
            {!a.done && (
              <span class="aw-bar" aria-hidden="true">
                <i style={{ width: `${(a.value / a.need) * 100}%` }} />
              </span>
            )}
          </button>
        ))}
      </div>
      {sel && (
        <p class="aw-note">
          <b>{sel.title}.</b> {sel.text}
          {sel.done ? (
            <em class="ok"> · отримано</em>
          ) : (
            <em>
              {' '}
              · {fmt(sel.value, 0)} з {fmt(sel.need, 0)}
              {sel.unit}
            </em>
          )}
        </p>
      )}
    </section>
  );
}

/**
 * Сповіщення про щойно отриману нагороду. Святкуємо лише те, що людина заробила зараз: коли за раз
 * змінилось кілька днів (підтягнулись з акаунта, відновили копію, додали приклад) — мовчки запамʼятовуємо.
 */
export function useAwardToasts(days, goal, celebrate, pride) {
  const seen = useRef(null); // { days, ids }
  useEffect(() => {
    const done = awards(days, goal).filter((a) => a.done);
    const prev = seen.current;
    seen.current = { days, ids: new Set(done.map((a) => a.id)) };
    if (!prev) return;
    const changed = [...new Set([...Object.keys(prev.days), ...Object.keys(days)])].filter((d) => prev.days[d] !== days[d]).length;
    const fresh = changed === 1 ? done.filter((a) => !prev.ids.has(a.id)) : [];
    for (const a of fresh) toast(`Нагорода: ${a.title}`, 'ok', null, { after: true, emoji: a.icon });
    if (fresh.length && celebrate) confetti({ y: 0.3, count: 90, colors: pride ? PRIDE_COLORS : undefined });
  }, [days, goal]);
}
