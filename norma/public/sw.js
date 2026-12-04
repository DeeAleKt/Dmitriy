// Сервіс-воркер: тримає на телефоні повну копію застосунку (код, стилі, шрифти, іконки, налаштування)
// і віддає її одразу, не чекаючи мережі, — тому калькулятор відкривається миттєво, працює без інтернету
// і тоді, коли мережа не пускає на сайт.
//
// Оновлення. Копія кожної версії незмінна (імʼя кешу містить версію), тож мережа для неї не потрібна.
// Цей файл браузер перевіряє сам; коли вийшла нова версія, вона завантажується у фоні цілою (усе або нічого)
// і вмикається, а сторінка перезавантажується — одразу, якщо людина ще нічого не чіпала, інакше коли
// наступного разу повернеться до застосунку (див. index.html).
//
// Дані працівника тут не кешуються: їх зберігає сам калькулятор на телефоні й дописує на сервер,
// щойно звʼязок зʼявиться.
const CACHE = 'norma-__VERSION__';
const CORE = ['./', './app.js?v=__VERSION__', './app.css?v=__VERSION__', './config.js?v=__VERSION__', './manifest.webmanifest', './icons/icon.svg'];
// без шрифтів застосунок працює (системний шрифт), тому їх відсутність оновлення не зриває
const EXTRA = ['./fonts/unbounded-cyrillic.woff2', './fonts/unbounded-latin.woff2'];
const ROOT = new URL('./', self.location).pathname;

// На хостингу Firebase кожна наша відповідь має заголовок X-Norma (див. firebase.json). Відповідь без нього —
// чужа сторінка (напр., «сайт заблоковано» від мережі): у копію вона не потрапляє.
const STRICT = /\.(web\.app|firebaseapp\.com)$/.test(location.hostname);
const ours = (res) => res.ok && (!STRICT || res.headers.get('x-norma') === '1');

async function fetchOurs(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!ours(res)) throw new Error(`не наша відповідь: ${url}`);
  return res;
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // усе або нічого: щось не завантажилось (чи мережа підсунула чужу сторінку) — лишається попередня версія
      await Promise.all(CORE.map(async (url) => cache.put(url, await fetchOurs(url))));
      await Promise.all(EXTRA.map((url) => fetchOurs(url).then((res) => cache.put(url, res), () => {})));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function handle(req, shell) {
  const cache = await caches.open(CACHE);
  const hit = (await cache.match(req)) || (shell ? await cache.match('./') : undefined);
  if (hit) return hit;
  // чого в копії немає (напр., іконка для головного екрана) — з мережі, і наше докешовуємо
  const res = await fetch(req);
  if (ours(res) && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // службові адреси Firebase (/__/auth/handler, /__/auth/iframe — вхід через Google) — лише з мережі, як є:
  // заголовка X-Norma вони не мають, і без цього рядка замість обробника входу відкривалась копія застосунку
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/__/')) return;
  if (url.pathname === `${ROOT}sw.js`) return; // сам воркер — завжди з мережі, інакше оновлення не прийдуть
  // головна сторінка з будь-якими параметрами (?source=pwa тощо) — це та сама оболонка застосунку
  const shell = req.mode === 'navigate' && (url.pathname === ROOT || url.pathname === `${ROOT}index.html`);
  e.respondWith(handle(req, shell));
});
