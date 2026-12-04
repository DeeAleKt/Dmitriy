// Стенд для перевірки синхронізації з акаунтом без сервера й без емуляторів (їм потрібна Java).
// Бере калькулятор зі збірки для claude.ai (dist/calc-artifact.html) і підставляє «акаунт», що поводиться
// як Firestore: одразу віддає локальний знімок, а після підтвердження — документ із ключами за абеткою
// (саме через цей порядок свій же збережений день колись здавався застосунку чужою зміною).
//
//   npm run build && npm run harness   →  dist/harness/index.html
//   python3 -m http.server 5181 --bind 127.0.0.1 --directory dist/harness
//
// У консолі сторінки: __fake.log — усі записи «на сервер», __fake.db — що там лежить, __fake.emit() — ще один знімок.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;

const fake = `
(() => {
  const KEY = 'fake.db';
  const db = new Map(Object.entries(JSON.parse(localStorage.getItem(KEY) || '{}')));
  const subs = new Set();
  const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v);
  const persist = () => localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(db)));
  const snap = (over, fromCache = false) => {
    const m = new Map(db);
    if (over) for (const [k, v] of over) v === null ? m.delete(k) : m.set(k, v);
    return { docs: [...m].map(([id, b]) => ({ id, data: () => b })), empty: !m.size, metadata: { fromCache } };
  };
  const emit = (s) => subs.forEach((f) => f(s));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__fake = { db, log: [], emit: () => emit(snap()) };
  const col = {
    doc: (id) => ({
      // як Firestore: спершу знімок зі своїм записом «як є», за чверть секунди — підтверджений (ключі за абеткою)
      set: async (b) => {
        window.__fake.log.push(['set', id]);
        emit(snap([[id, b]]));
        await wait(250);
        db.set(id, sortKeys(b));
        persist();
        emit(snap());
        setTimeout(() => emit(snap()), 60);
      },
      delete: async () => {
        window.__fake.log.push(['delete', id]);
        emit(snap([[id, null]]));
        await wait(250);
        db.delete(id);
        persist();
        emit(snap());
      },
    }),
    onSnapshot: (next) => {
      subs.add(next);
      setTimeout(() => next(snap(null, true)), 30);
      setTimeout(() => next(snap()), 200);
      return () => subs.delete(next);
    },
  };
  window.claude = { use: async (n) => (n === 'db' ? { collection: () => col } : { id: async () => 'u1', can: async () => true }) };
})();
`;

const app = readFileSync(join(root, 'dist/calc-artifact.html'), 'utf8');
const html =
  '<!doctype html>\n<html lang="uk" data-pride>\n<head>\n<meta charset="utf-8">\n' +
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' +
  `<script>${fake}</script>\n</head>\n<body>\n${app}</body>\n</html>\n`;
mkdirSync(join(root, 'dist/harness'), { recursive: true });
writeFileSync(join(root, 'dist/harness/index.html'), html);
console.log(`  стенд синхронізації: dist/harness/index.html (${Math.round(html.length / 1024)} КБ)`);
