// Памʼять браузера (localStorage): миттєвий кеш і запасне сховище.
// В акаунті дані лежать на сервері — див. cloud.js; тут лише копія для швидкого запуску й роботи без мережі.
// Кожен акаунт має власні ключі (norma.v2.u.<id>.*), щоб на спільному телефоні дані різних людей не змішались.
import { DEFAULT_SETTINGS, isBlank, newKey, normalizeSettings, num, pickShift, SETTINGS_V, shiftLength, toISO } from './model.js';

const LEGACY = 'norma.v2.';
let prefix = LEGACY;
const keys = (p = prefix) => ({ settings: `${p}settings`, days: `${p}days`, draft: `${p}draft` });
let K = keys();

/** Перемкнути памʼять на акаунт (uid) або на спільну без акаунта (null). */
export function setScope(uid) {
  prefix = uid ? `${LEGACY}u.${uid}.` : LEGACY;
  K = keys();
}

/** Дані калькулятора, що лишились на телефоні без акаунта (щоб запропонувати перенести їх в акаунт). */
export function legacyData() {
  const k = keys(LEGACY);
  const days = read(k.days, null);
  if (!days || typeof days !== 'object' || !Object.values(days).some((r) => r && !r.sample)) return null;
  return { settings: normalizeSettings(read(k.settings, null)), days };
}

export function clearLegacy() {
  try {
    Object.values(keys(LEGACY)).forEach((k) => localStorage.removeItem(k));
  } catch {
    /* сховище недоступне */
  }
}

function read(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const saveSettings = (s) => write(K.settings, s);
export const saveDays = (d) => write(K.days, d);
export const saveDraft = (d) => write(K.draft, d);

export function clearAll() {
  try {
    Object.values(K).forEach((k) => localStorage.removeItem(k));
  } catch {
    /* сховище недоступне */
  }
}

const str = (v) => (v === '' || v == null || !(num(v) > 0) ? '' : String(v).replace('.', ','));

/**
 * Рядки чернетки з запису (числа → рядки для полів вводу).
 * keep — чернетка, яку зараз бачить людина: її ключі рядків лишаються (поля не перестворюються і не
 * втрачають фокус), а рядки виробів, яких у записі бути не може (ще без норми), дописуються в кінець.
 */
export function draftFromRecord(r, keep = null) {
  const mine = keep?.products || [];
  const saved = mine.filter((p) => num(p.norm) > 0); // ці рядки є в записі — у тому ж порядку
  const spare = mine.filter((p) => !(num(p.norm) > 0));
  const products = r.products.map((p, i) => ({ key: saved[i]?.key || newKey(), name: p.name || '', norm: str(p.norm), qty: str(p.qty), ...(p.approx ? { approx: true } : {}) }));
  return {
    date: r.date,
    shiftName: r.shiftName || '',
    start: r.start,
    end: r.end,
    brk: r.brk,
    products: products.length || spare.length ? [...products, ...spare] : [{ key: newKey(), name: '', norm: '', qty: '' }],
    downtime: r.downtime.map((d, i) => ({ key: keep?.downtime?.[i]?.key || newKey(), reason: d.reason, min: d.min })),
    others: r.others.map((o, i) => ({ key: keep?.others?.[i]?.key || newKey(), kind: o.kind, min: o.min })),
  };
}

/**
 * Нова чернетка на дату: вироби — як в останній збережений день перед нею (кількості порожні),
 * бо зазвичай роблять те саме. Зміна: сьогодні — за годинником (pickShift), для минулих дат — як у
 * попередній день. Вхід і вихід — за графіком зміни, а не фактичні вчорашні: їх працівник поправить сам.
 */
export function newDraft(date, settings, days, now = new Date()) {
  const prevDate = Object.keys(days)
    .filter((d) => d < date && !days[d].sample)
    .sort()
    .pop();
  const prev = prevDate ? days[prevDate] : null;
  const shift = pickShift(settings.shifts, { prevName: prev?.shiftName, now: date === toISO(now) ? now : null });
  return {
    date,
    shiftName: shift.name,
    start: shift.start,
    end: shift.end,
    brk: shift.brk,
    auto: true, // зміну підставив калькулятор; щойно працівник обере сам — прапорець знімається
    products: prev?.products?.length
      ? prev.products.map((p) => ({ key: newKey(), name: p.name || '', norm: str(p.norm), qty: '', ...(p.approx ? { approx: true } : {}) }))
      : [{ key: newKey(), name: '', norm: '', qty: '' }],
    downtime: [],
    others: [],
  };
}

/** Перенесення даних першої версії калькулятора (збережені вироби, зміна, тема). */
function migrateV1(todayISO) {
  const st = read('norma.calc.state.v1', null);
  const presets = read('norma.calc.presets.v1', null);
  const theme = read('norma.calc.theme', null);
  if (!st && !presets && !theme) return null;
  const settings = { ...DEFAULT_SETTINGS };
  if (Array.isArray(presets))
    settings.products = presets
      .filter((p) => p && num(p.norm) > 0)
      .map((p) => ({ id: newKey(), name: String(p.name || '').trim(), norm: num(p.norm) }));
  if (st && num(st.base) > 0) settings.base = num(st.base);
  if (theme === 'light' || theme === 'dark') settings.theme = theme;
  let draft = null;
  if (st && shiftLength(st.start, st.end) > 0) {
    const match = settings.shifts.find((s) => s.start === st.start && s.end === st.end);
    draft = {
      date: todayISO,
      shiftName: match ? match.name : '',
      start: st.start,
      end: st.end,
      brk: num(st.brk),
      products: (Array.isArray(st.products) && st.products.length ? st.products : [{}]).map((p) => ({
        key: newKey(),
        name: String(p.name || ''),
        norm: str(p.norm),
        qty: str(p.qty),
      })),
      downtime: num(st.downtime) > 0 ? [{ key: newKey(), reason: 'Інше', min: num(st.downtime) }] : [],
      others: (Array.isArray(st.others) ? st.others : [])
        .filter((o) => num(o.minutes) > 0)
        .map((o) => ({ key: newKey(), kind: String(o.label || '').trim() || 'Інше', min: num(o.minutes) })),
    };
  }
  return { settings, draft };
}

function validDraft(d) {
  return (
    d &&
    typeof d.date === 'string' &&
    Array.isArray(d.products) &&
    Array.isArray(d.downtime) &&
    Array.isArray(d.others) &&
    typeof d.start === 'string'
  );
}

export function loadAll(todayISO, now = new Date()) {
  let settings = read(K.settings, null);
  let draft = read(K.draft, null);
  let migrated = false;
  if (!settings && prefix === LEGACY) {
    const m = migrateV1(todayISO);
    if (m) {
      settings = m.settings;
      draft = draft || m.draft;
      migrated = true;
    }
  }
  const regraph = !(num(settings?.v) >= SETTINGS_V); // зміни в налаштуваннях щойно замінено новим графіком
  settings = normalizeSettings(settings);
  let days = read(K.days, {});
  if (!days || typeof days !== 'object' || Array.isArray(days)) days = {};
  if (!validDraft(draft)) draft = days[todayISO] ? draftFromRecord(days[todayISO]) : newDraft(todayISO, settings, days, now);
  else {
    const known = settings.shifts.some((x) => x.name === draft.shiftName);
    const fresh = !days[draft.date] && isBlank(draft); // ще нічого не внесено
    const isToday = draft.date === todayISO;
    // Зміну в чернетці підставляємо заново, якщо:
    //  • день порожній, а графік змінився або такої зміни вже немає;
    //  • день порожній і сьогоднішній, а зміну обирав калькулятор — тоді за годинником (відкрили зранку — 1-ша, після обіду — 2-га);
    //  • сьогоднішній день уже почали, але за зміною зі старого графіка (одразу після його заміни). Вироби й кількості лишаються.
    if (fresh ? regraph || !known || (isToday && draft.auto) : regraph && isToday && draft.shiftName && !known) {
      const prevDate = Object.keys(days).filter((d) => d < draft.date && !days[d].sample).sort().pop();
      const x = pickShift(settings.shifts, { prevName: days[prevDate]?.shiftName, now: isToday ? now : null });
      draft = { ...draft, shiftName: x.name, start: x.start, end: x.end, brk: x.brk, auto: true };
    }
  }
  if (migrated) {
    saveSettings(settings);
    saveDraft(draft);
  }
  return { settings, days, draft };
}
